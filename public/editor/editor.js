// editor.js - Editor state, grid, undo/redo, tile painting

import { Level, emptyLevel } from '../game/level.js';
import { TILE } from '../game/physics.js';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../game/engine.js';
import {
  drawBackground, drawTiles, drawEditorEntities, drawHoverCell, drawSpawnMarker
} from '../game/renderer.js';

const MAX_HISTORY = 50;

/** Editor state */
const ed = {
  level: null,
  canvas: null,
  ctx: null,
  camera: { x: 0, y: 0 },
  zoom: 1,                 // 0.5 .. 3
  activeTile: 1,           // current tile to paint; 0 == erase
  tool: 'paint',           // paint | erase | spawn | entity-move | eraser
  isPanning: false,
  panStart: null,
  isMouseDown: false,      // left
  isRightDown: false,
  lastPaintedKey: null,    // dedupe tile paints during drag
  history: [],             // each entry: snapshot of tiles + spawn + entities (compact)
  historyIndex: -1,        // points to latest applied state
  hoverTx: -1,
  hoverTy: -1,
  selectedEntity: null,
  pendingPlaceEntity: null,  // after clicking entity tool, place on next click
  onEntitySelect: null,      // callback to UI to show props
  onStateChanged: null
};

export function initEditor(level, canvas, ctx) {
  ed.level = level;
  ed.canvas = canvas;
  ed.ctx = ctx;
  ed.camera = { x: 0, y: 0 };
  ed.zoom = 1;
  ed.history = [];
  ed.historyIndex = -1;
  ed.selectedEntity = null;
  pushHistory();
}

export function loadIntoEditor(data) {
  ed.level = new Level(data);
  ed.camera = { x: 0, y: 0 };
  ed.zoom = 1;
  ed.history = [];
  ed.historyIndex = -1;
  ed.selectedEntity = null;
  pushHistory();
  if (ed.onStateChanged) ed.onStateChanged();
}

export function getEditorLevel() {
  return ed.level;
}

export function setActiveTile(tileId) {
  ed.activeTile = tileId;
  ed.tool = tileId === 0 ? 'erase' : 'paint';
  ed.pendingPlaceEntity = null;
}

export function setTool(tool) {
  ed.tool = tool;
  if (tool === 'paint') {/* keep activeTile */}
  if (tool === 'erase') ed.activeTile = 0;
  if (tool === 'spawn') {}
  if (tool === 'entity-move') ed.pendingPlaceEntity = null;
  if (tool === 'entity-place') {
    ed.pendingPlaceEntity = 'moving_platform';
  }
}

export function getActiveTile() { return ed.activeTile; }
export function getCurrentTool() { return ed.tool; }

export function setOnEntitySelect(cb) { ed.onEntitySelect = cb; }
export function setOnStateChanged(cb) { ed.onStateChanged = cb; }
export function getSelectedEntity() { return ed.selectedEntity; }

export function deleteSelectedEntity() {
  if (!ed.selectedEntity) return;
  const idx = ed.level.entities.indexOf(ed.selectedEntity);
  if (idx >= 0) {
    ed.level.entities.splice(idx, 1);
    ed.selectedEntity = null;
    pushHistory();
    if (ed.onEntitySelect) ed.onEntitySelect(null);
    if (ed.onStateChanged) ed.onStateChanged();
  }
}

export function updateEntityProperty(entity, key, value) {
  if (!entity) return;
  entity[key] = value;
  // If origin changed, reset motion origin
  if (key === 'x' || key === 'y') {
    entity._origin = { x: entity.x, y: entity.y };
  }
  // Don't push history on every keystroke - UI can commit
}

export function commitEntityEdit() {
  pushHistory();
  if (ed.onStateChanged) ed.onStateChanged();
}

// --- Undo / Redo ---
function snapshot() {
  return JSON.stringify(ed.level.serialize());
}
function restore(snap) {
  const data = JSON.parse(snap);
  ed.level = new Level(data);
  ed.selectedEntity = null;
  if (ed.onEntitySelect) ed.onEntitySelect(null);
}

function pushHistory() {
  // Drop any redo future
  ed.history = ed.history.slice(0, ed.historyIndex + 1);
  ed.history.push(snapshot());
  if (ed.history.length > MAX_HISTORY + 1) {
    ed.history.shift();
  } else {
    ed.historyIndex++;
  }
}

export function undo() {
  if (ed.historyIndex > 0) {
    ed.historyIndex--;
    restore(ed.history[ed.historyIndex]);
    if (ed.onStateChanged) ed.onStateChanged();
  }
}
export function redo() {
  if (ed.historyIndex < ed.history.length - 1) {
    ed.historyIndex++;
    restore(ed.history[ed.historyIndex]);
    if (ed.onStateChanged) ed.onStateChanged();
  }
}

// --- Helpers ---
function screenToTile(mx, my) {
  const worldX = (mx / ed.zoom) + ed.camera.x;
  const worldY = (my / ed.zoom) + ed.camera.y;
  return {
    tx: Math.floor(worldX / ed.level.tileSize),
    ty: Math.floor(worldY / ed.level.tileSize),
    wx: worldX, wy: worldY
  };
}

function entityAtWorld(wx, wy) {
  for (let i = ed.level.entities.length - 1; i >= 0; i--) {
    const e = ed.level.entities[i];
    if (wx >= e.x && wx <= e.x + e.width && wy >= e.y && wy <= e.y + e.height) {
      return e;
    }
  }
  return null;
}

// --- Per-frame update (called from main loop when screen==='editor') ---
export function runEditorFrame(input, dt) {
  if (!ed.level) return;

  // Keyboard shortcuts for tiles
  for (let i = 1; i <= 9; i++) {
    if (input.wasPressed(String(i))) {
      setActiveTile(i);
      if (ed.onStateChanged) ed.onStateChanged();
    }
  }
  if (input.wasPressed('0')) {
    setActiveTile(0);
    if (ed.onStateChanged) ed.onStateChanged();
  }
  if (input.wasPressed('s')) { ed.tool = 'spawn'; if (ed.onStateChanged) ed.onStateChanged(); }
  if (input.wasPressed('g')) { setActiveTile(TILE.GOAL); if (ed.onStateChanged) ed.onStateChanged(); }

  // Undo/redo
  const ctrl = input.isDown('Control') || input.isDown('Meta');
  if (ctrl && input.wasPressed('z')) undo();
  if (ctrl && input.wasPressed('y')) redo();

  // Zoom
  if (input.mouse.wheel !== 0) {
    const oldZoom = ed.zoom;
    ed.zoom = Math.max(0.5, Math.min(3, ed.zoom - input.mouse.wheel * 0.1));
    // Zoom centered on mouse: keep world position under mouse stable
    const mx = input.mouse.x, my = input.mouse.y;
    const worldXBefore = (mx / oldZoom) + ed.camera.x;
    const worldYBefore = (my / oldZoom) + ed.camera.y;
    const worldXAfter = (mx / ed.zoom) + ed.camera.x;
    const worldYAfter = (my / ed.zoom) + ed.camera.y;
    ed.camera.x += worldXBefore - worldXAfter;
    ed.camera.y += worldYBefore - worldYAfter;
  }

  // Panning: space held = pan mode, or middle-click drag
  const spaceHeld = input.isDown(' ');
  const wantsPan = (spaceHeld && input.mouse.left) || input.mouse.middle;

  if (wantsPan && !ed.isPanning) {
    ed.isPanning = true;
    ed.panStart = { x: input.mouse.x, y: input.mouse.y, camX: ed.camera.x, camY: ed.camera.y };
  }
  if (ed.isPanning && !(input.mouse.middle || (spaceHeld && input.mouse.left))) {
    ed.isPanning = false;
  }
  if (ed.isPanning && ed.panStart) {
    const dx = (input.mouse.x - ed.panStart.x) / ed.zoom;
    const dy = (input.mouse.y - ed.panStart.y) / ed.zoom;
    ed.camera.x = ed.panStart.camX - dx;
    ed.camera.y = ed.panStart.camY - dy;
  }

  // Hover tile
  const mouseInBounds = input.mouse.x >= 0 && input.mouse.x < CANVAS_WIDTH &&
                        input.mouse.y >= 0 && input.mouse.y < CANVAS_HEIGHT;
  const tc = screenToTile(input.mouse.x, input.mouse.y);
  ed.hoverTx = tc.tx;
  ed.hoverTy = tc.ty;

  // Painting & clicks
  if (!ed.isPanning && mouseInBounds) {
    // Left click start
    if (input.mouse.leftPressed && !spaceHeld) {
      onLeftClick(tc);
    }
    // Right click start = erase (single click)
    if (input.mouse.rightPressed) {
      if (tc.tx >= 0 && tc.ty >= 0 && tc.tx < ed.level.width && tc.ty < ed.level.height) {
        ed.level.setTile(tc.tx, tc.ty, 0);
        ed.lastPaintedKey = `${tc.tx},${tc.ty}`;
      }
    }
    // Dragging: paint continuously (only for paint/erase tools)
    if (input.mouse.left && !spaceHeld && (ed.tool === 'paint' || ed.tool === 'erase')) {
      const k = `${tc.tx},${tc.ty}`;
      if (k !== ed.lastPaintedKey && tc.tx >= 0 && tc.ty >= 0 && tc.tx < ed.level.width && tc.ty < ed.level.height) {
        paintTile(tc.tx, tc.ty);
        ed.lastPaintedKey = k;
      }
    }
    if (input.mouse.right) {
      const k = `${tc.tx},${tc.ty}`;
      if (k !== ed.lastPaintedKey && tc.tx >= 0 && tc.ty >= 0 && tc.tx < ed.level.width && tc.ty < ed.level.height) {
        ed.level.setTile(tc.tx, tc.ty, 0);
        ed.lastPaintedKey = k;
      }
    }
    // On mouse release, commit history
    if (input.mouse.leftReleased || input.mouse.rightReleased) {
      ed.lastPaintedKey = null;
      pushHistory();
      if (ed.onStateChanged) ed.onStateChanged();
    }
  }

  // Delete selected entity with Delete
  if (ed.selectedEntity && (input.wasPressed('Delete') || input.wasPressed('Backspace'))) {
    deleteSelectedEntity();
  }

  // Render editor
  renderEditor();
}

function onLeftClick(tc) {
  if (tc.tx < 0 || tc.ty < 0 || tc.tx >= ed.level.width || tc.ty >= ed.level.height) return;

  if (ed.tool === 'spawn') {
    ed.level.spawn.x = tc.tx;
    ed.level.spawn.y = tc.ty;
    pushHistory();
    if (ed.onStateChanged) ed.onStateChanged();
    return;
  }

  if (ed.tool === 'entity-place') {
    // Place a moving platform at clicked position
    const entity = {
      type: 'moving_platform',
      x: tc.tx * ed.level.tileSize,
      y: tc.ty * ed.level.tileSize,
      width: 96, height: 16,
      moveAxis: 'x', distance: 128, speed: 1.5,
      _origin: { x: tc.tx * ed.level.tileSize, y: tc.ty * ed.level.tileSize },
      _dir: 1, _alive: true, vx: 0, vy: 0
    };
    ed.level.entities.push(entity);
    ed.selectedEntity = entity;
    ed.tool = 'entity-move';
    pushHistory();
    if (ed.onEntitySelect) ed.onEntitySelect(entity);
    if (ed.onStateChanged) ed.onStateChanged();
    return;
  }

  if (ed.tool === 'entity-move') {
    // Select entity if clicked on one
    const ent = entityAtWorld(tc.wx, tc.wy);
    ed.selectedEntity = ent;
    if (ed.onEntitySelect) ed.onEntitySelect(ent);
    return;
  }

  // Painting
  if (ed.tool === 'paint' || ed.tool === 'erase') {
    paintTile(tc.tx, tc.ty);
    ed.lastPaintedKey = `${tc.tx},${tc.ty}`;
  }
}

function paintTile(tx, ty) {
  // Check if clicking on an existing entity for selection-first UX? No - painting overrides.
  // Special: if painting goal tile, remove any existing goal tiles first? Keep simple - allow multiple.
  ed.level.setTile(tx, ty, ed.activeTile);
}

// --- Render ---
function renderEditor() {
  const ctx = ed.ctx;
  ctx.save();
  drawBackground(ctx);

  // Apply zoom
  ctx.scale(ed.zoom, ed.zoom);

  drawTiles(ctx, ed.level, ed.camera, { showGrid: true, zoom: ed.zoom });
  drawEditorEntities(ctx, ed.level, ed.camera, ed.selectedEntity);
  drawSpawnMarker(ctx, ed.level, ed.camera);
  drawHoverCell(ctx, ed.level, ed.camera, ed.hoverTx, ed.hoverTy);

  // Goal marker helper (draws label on any goal tiles)
  for (let r = 0; r < ed.level.height; r++) {
    for (let c = 0; c < ed.level.width; c++) {
      if (ed.level.tiles[r][c] === TILE.GOAL) {
        const ts = ed.level.tileSize;
        const px = c * ts - ed.camera.x;
        const py = r * ts - ed.camera.y;
        ctx.strokeStyle = '#f6e05e';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 1, py + 1, ts - 2, ts - 2);
      }
    }
  }

  ctx.restore();

  // Info text (in screen space, not zoomed)
  ctx.fillStyle = 'rgba(13, 13, 20, 0.85)';
  ctx.fillRect(8, CANVAS_HEIGHT - 22, 260, 16);
  ctx.fillStyle = '#a0a0c0';
  ctx.font = '11px "Courier New"';
  ctx.textAlign = 'left';
  const dims = `${ed.level.width}x${ed.level.height}`;
  const zoomStr = `${ed.zoom.toFixed(2)}x`;
  const coord = `(${ed.hoverTx},${ed.hoverTy})`;
  ctx.fillText(`${dims} | zoom ${zoomStr} | tile ${coord} | tool: ${ed.tool}`, 12, CANVAS_HEIGHT - 10);
}
