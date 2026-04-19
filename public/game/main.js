// main.js - Screen manager: title → game → editor → level clear → browse

import { Input, Loop, getContext, CANVAS_WIDTH, CANVAS_HEIGHT } from './engine.js';
import { Level, loadLevel, emptyLevel } from './level.js';
import { Player, STATE } from './player.js';
import {
  drawBackground, drawTiles, drawEntities, drawPlayer, drawDeathFlash,
  StarField
} from './renderer.js';
import { initEditor, runEditorFrame, getEditorLevel, loadIntoEditor } from '../editor/editor.js';
import { initEditorUI } from '../editor/editor-ui.js';

const { canvas, ctx } = getContext();
const input = new Input();
input.bindCanvas(canvas);

// --- App state ---
const state = {
  screen: 'title',    // 'title' | 'game' | 'editor' | 'clear' | 'browse'
  level: null,        // Active Level instance during gameplay
  levelTemplate: null, // Pristine level to restart
  player: null,
  camera: { x: 0, y: 0 },
  startTime: 0,
  elapsedMs: 0,
  deathFlashFrames: 0,
  returnTo: 'title',  // where to go from game (title or editor)
  stars: new StarField(),
  titleFrame: 0
};

// --- Screen helpers ---
function showScreen(name) {
  const ids = ['titleScreen', 'gameHud', 'clearScreen', 'editorUI', 'browseScreen'];
  for (const id of ids) {
    const el = document.getElementById(id);
    el.classList.remove('active');
  }
  if (name === 'title') document.getElementById('titleScreen').classList.add('active');
  if (name === 'game')  document.getElementById('gameHud').classList.add('active');
  if (name === 'clear') document.getElementById('clearScreen').classList.add('active');
  if (name === 'editor') document.getElementById('editorUI').classList.add('active');
  if (name === 'browse') document.getElementById('browseScreen').classList.add('active');
  input.clearKeys();
}

function setScreen(name) {
  state.screen = name;
  showScreen(name);
  if (name === 'browse') refreshBrowseList();
}

// --- Gameplay ---
async function startGameFromUrl(url, returnTo = 'title') {
  try {
    const level = await loadLevel(url);
    startGameWithLevel(level, returnTo);
  } catch (err) {
    alert('Failed to load level: ' + err.message);
  }
}

function startGameWithLevel(level, returnTo = 'title') {
  // Store a fresh-data clone as template so restart works
  state.levelTemplate = level.serialize();
  state.level = new Level(state.levelTemplate);
  state.player = new Player(state.level.spawn, state.level.tileSize);
  state.camera = { x: 0, y: 0 };
  state.startTime = performance.now();
  state.elapsedMs = 0;
  state.deathFlashFrames = 0;
  state.returnTo = returnTo;
  document.getElementById('hudLevelName').textContent = state.level.name;
  setScreen('game');
}

function restartCurrentLevel() {
  if (!state.levelTemplate) return;
  const prevDeaths = state.player ? state.player.deaths : 0;
  state.level = new Level(state.levelTemplate);
  state.player = new Player(state.level.spawn, state.level.tileSize);
  state.player.deaths = prevDeaths;
  state.camera = { x: 0, y: 0 };
  state.startTime = performance.now() - state.elapsedMs;
  setScreen('game');
}

function updateCamera() {
  // Center camera on player, clamped to level bounds
  const level = state.level;
  const targetX = state.player.x + state.player.width / 2 - CANVAS_WIDTH / 2;
  const targetY = state.player.y + state.player.height / 2 - CANVAS_HEIGHT / 2;
  const maxX = Math.max(0, level.width * level.tileSize - CANVAS_WIDTH);
  const maxY = Math.max(0, level.height * level.tileSize - CANVAS_HEIGHT);
  // simple lerp for smoothness
  state.camera.x += (Math.max(0, Math.min(maxX, targetX)) - state.camera.x) * 0.15;
  state.camera.y += (Math.max(0, Math.min(maxY, targetY)) - state.camera.y) * 0.15;
}

function updateHud() {
  const d = String(state.player.deaths).padStart(3, '0');
  document.getElementById('hudDeaths').textContent = d;
  const s = Math.floor(state.elapsedMs / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  document.getElementById('hudTime').textContent = `${mm}:${ss}`;
}

function onWin() {
  document.getElementById('clearTime').textContent = document.getElementById('hudTime').textContent;
  document.getElementById('clearDeaths').textContent = String(state.player.deaths);
  setScreen('clear');
}

// --- Loop ---
const loop = new Loop({
  update: (dt) => {
    input.beginFrame();
    if (state.screen === 'title') {
      state.stars.update();
      state.titleFrame++;
      if (input.wasPressed('Enter')) {
        startGameFromUrl('/levels/base-level.json', 'title');
      }
    } else if (state.screen === 'game') {
      // Allow Escape to return
      if (input.wasPressed('Escape')) {
        setScreen(state.returnTo || 'title');
        return;
      }
      if (input.wasPressed('r')) {
        restartCurrentLevel();
        return;
      }
      // Track death flash
      const wasDying = state.player.state === STATE.DYING;
      const wasAlive = state.player.state === STATE.ALIVE;
      state.level.update(dt);
      state.player.update(input, state.level);
      if (wasAlive && state.player.state === STATE.DYING) {
        state.deathFlashFrames = 3;
      }
      if (state.deathFlashFrames > 0) state.deathFlashFrames--;

      state.elapsedMs = performance.now() - state.startTime;
      updateHud();
      updateCamera();

      if (state.player.state === STATE.WON) {
        onWin();
      }
    } else if (state.screen === 'editor') {
      runEditorFrame(input, dt);
    }
    // clear & browse screens are mostly DOM-driven
  },
  render: () => {
    if (state.screen === 'title') {
      state.stars.draw(ctx);
    } else if (state.screen === 'game') {
      drawBackground(ctx);
      drawTiles(ctx, state.level, state.camera);
      drawEntities(ctx, state.level, state.camera);
      drawPlayer(ctx, state.player, state.camera);
      drawDeathFlash(ctx, state.deathFlashFrames);
    } else if (state.screen === 'editor') {
      // editor renders in runEditorFrame
    } else if (state.screen === 'clear') {
      drawBackground(ctx);
      drawTiles(ctx, state.level, state.camera);
      drawEntities(ctx, state.level, state.camera);
    } else if (state.screen === 'browse') {
      drawBackground(ctx);
    }
  }
});

// --- Title screen buttons ---
document.querySelectorAll('#titleScreen [data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    const action = btn.getAttribute('data-action');
    if (action === 'play-base') startGameFromUrl('/levels/base-level.json', 'title');
    else if (action === 'open-editor') { initBlankEditor(); setScreen('editor'); }
    else if (action === 'browse-levels') setScreen('browse');
  });
});

// --- HUD buttons ---
document.getElementById('hudEditBtn').addEventListener('click', () => {
  // Load current level into editor
  if (state.levelTemplate) {
    loadIntoEditor(state.levelTemplate);
  } else {
    initBlankEditor();
  }
  setScreen('editor');
});
document.getElementById('hudMenuBtn').addEventListener('click', () => setScreen('title'));

// --- Clear screen buttons ---
document.querySelectorAll('#clearScreen [data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    const action = btn.getAttribute('data-action');
    if (action === 'play-again') {
      // Reset deaths too
      state.player = null;
      startGameWithLevel(new Level(state.levelTemplate), state.returnTo);
    } else if (action === 'go-editor') {
      if (state.levelTemplate) loadIntoEditor(state.levelTemplate);
      setScreen('editor');
    } else if (action === 'go-title') {
      setScreen('title');
    }
  });
});

// --- Browse screen buttons ---
document.querySelectorAll('#browseScreen [data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    const action = btn.getAttribute('data-action');
    if (action === 'go-title') setScreen('title');
  });
});

async function refreshBrowseList() {
  const list = document.getElementById('browseList');
  list.innerHTML = '<p class="muted">Loading...</p>';
  try {
    const res = await fetch('/api/levels');
    const levels = await res.json();
    if (!Array.isArray(levels) || levels.length === 0) {
      list.innerHTML = '<p class="muted">No uploaded levels yet. Go to the editor and upload one!</p>';
      return;
    }
    list.innerHTML = '';
    for (const lvl of levels) {
      const card = document.createElement('div');
      card.className = 'browse-card';
      const date = lvl.createdAt ? new Date(lvl.createdAt).toLocaleString() : '';
      card.innerHTML = `
        <div class="info">
          <div class="name"></div>
          <div class="meta"></div>
        </div>
        <div class="actions">
          <button class="btn small primary" data-play="${lvl.id}">Play</button>
          <button class="btn small" data-load="${lvl.id}">Load in Editor</button>
        </div>
      `;
      card.querySelector('.name').textContent = lvl.name;
      card.querySelector('.meta').textContent = `by ${lvl.author} · ${date}`;
      list.appendChild(card);
    }
    list.querySelectorAll('[data-play]').forEach(b => {
      b.addEventListener('click', () => startGameFromUrl(`/api/levels/${b.getAttribute('data-play')}`, 'title'));
    });
    list.querySelectorAll('[data-load]').forEach(b => {
      b.addEventListener('click', async () => {
        const id = b.getAttribute('data-load');
        try {
          const res = await fetch(`/api/levels/${id}`);
          const data = await res.json();
          loadIntoEditor(data);
          setScreen('editor');
        } catch (e) {
          alert('Failed to load: ' + e.message);
        }
      });
    });
  } catch (err) {
    list.innerHTML = `<p class="muted">Error: ${err.message}</p>`;
  }
}

// --- Editor ---
function initBlankEditor() {
  initEditor(emptyLevel(), canvas, ctx);
}

initEditorUI({
  onPlay: () => {
    const level = getEditorLevel();
    // Clone so editing after play doesn't mess up live state
    startGameWithLevel(new Level(level.serialize()), 'editor');
  },
  onBack: () => setScreen('title'),
  onNew: () => initBlankEditor(),
  onLoadLevel: (data) => loadIntoEditor(data)
});

// Initialize editor with blank level up front (so buttons work before first open)
initBlankEditor();

loop.start();

// Start on title
setScreen('title');
