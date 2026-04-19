// editor-ui.js - Editor UI panels, palette, toolbar, save/load/upload

import {
  setActiveTile, setTool, getActiveTile, getCurrentTool,
  setOnEntitySelect, setOnStateChanged,
  getSelectedEntity, deleteSelectedEntity,
  updateEntityProperty, commitEntityEdit,
  getEditorLevel, loadIntoEditor, undo, redo
} from './editor.js';

import { TILE } from '../game/physics.js';

const TILE_DEFS = [
  { id: 1, name: 'Solid',      color: '#4a5568' },
  { id: 2, name: 'Spike↑',     color: '#e53e3e' },
  { id: 3, name: 'Spike↓',     color: '#e53e3e' },
  { id: 4, name: 'Spike←',     color: '#e53e3e' },
  { id: 5, name: 'Spike→',     color: '#e53e3e' },
  { id: 6, name: 'Goal',       color: '#48bb78' },
  { id: 8, name: 'JumpPad',    color: '#f6ad55' },
  { id: 9, name: 'Crumble',    color: '#a0aec0' },
  { id: 0, name: 'Erase',      color: '#1a1a28' },
];

const TOOL_DEFS = [
  { id: 'paint',         name: 'Paint' },
  { id: 'erase',         name: 'Erase' },
  { id: 'spawn',         name: 'Spawn' },
  { id: 'entity-place',  name: 'Add Platform' },
  { id: 'entity-move',   name: 'Select Entity' },
];

let callbacks = null;

export function initEditorUI(cbs) {
  callbacks = cbs;

  // Wire toolbar buttons
  document.querySelectorAll('#editorUI [data-ed]').forEach(btn => {
    btn.addEventListener('click', () => onToolbarAction(btn.getAttribute('data-ed')));
  });

  // Build palette
  const paletteEl = document.getElementById('edPalette');
  paletteEl.innerHTML = '';
  for (const t of TILE_DEFS) {
    const el = document.createElement('div');
    el.className = 'palette-item';
    el.dataset.tile = String(t.id);
    el.innerHTML = `<div class="swatch" style="background: ${t.color}; border: 1px solid #0d0d14;"></div><div>${t.name}</div>`;
    el.addEventListener('click', () => {
      setActiveTile(t.id);
      if (t.id !== 0) setTool('paint');
      else setTool('erase');
      refreshSelections();
    });
    paletteEl.appendChild(el);
  }

  // Build tools
  const toolsEl = document.getElementById('edTools');
  toolsEl.innerHTML = '';
  for (const t of TOOL_DEFS) {
    const el = document.createElement('div');
    el.className = 'tool-item';
    el.dataset.tool = t.id;
    el.textContent = t.name;
    el.addEventListener('click', () => {
      setTool(t.id);
      refreshSelections();
    });
    toolsEl.appendChild(el);
  }

  // File input for Load
  const fileInput = document.getElementById('edFileInput');
  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      // Very light validation
      if (!data.tiles || !data.width || !data.height || !data.spawn) {
        alert('Invalid level JSON: missing required fields');
        return;
      }
      loadIntoEditor(data);
      // Update meta fields
      document.getElementById('edName').value = data.name || 'My Level';
      document.getElementById('edAuthor').value = data.author || 'Anon';
    } catch (err) {
      alert('Failed to parse level JSON: ' + err.message);
    } finally {
      fileInput.value = '';
    }
  });

  // Entity selection callback
  setOnEntitySelect(entity => renderPropsPanel(entity));
  setOnStateChanged(() => {
    refreshSelections();
    // Re-render props in case selection changed
    renderPropsPanel(getSelectedEntity());
  });

  // Initial
  refreshSelections();
  renderPropsPanel(null);

  // Keep name/author in sync with level on type
  document.getElementById('edName').addEventListener('input', (e) => {
    const lvl = getEditorLevel();
    if (lvl) lvl.name = e.target.value;
  });
  document.getElementById('edAuthor').addEventListener('input', (e) => {
    const lvl = getEditorLevel();
    if (lvl) lvl.author = e.target.value;
  });

  // Handle Ctrl+Z/Y on the window as a safety fallback when editor isn't focused but visible
  // (editor.js also does its own input-based shortcuts)
}

function onToolbarAction(action) {
  switch (action) {
    case 'new': {
      if (confirm('Clear level and start a new one?')) {
        if (callbacks && callbacks.onNew) callbacks.onNew();
        document.getElementById('edName').value = 'My Level';
        document.getElementById('edAuthor').value = 'Anon';
        refreshSelections();
        renderPropsPanel(null);
      }
      break;
    }
    case 'save': {
      const level = getEditorLevel();
      if (!level) return;
      syncMeta();
      const data = level.serialize();
      delete data.id;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (level.name || 'level').replace(/[^a-z0-9_\-]+/gi, '_') + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      break;
    }
    case 'load': {
      document.getElementById('edFileInput').click();
      break;
    }
    case 'play': {
      syncMeta();
      if (callbacks && callbacks.onPlay) callbacks.onPlay();
      break;
    }
    case 'upload': {
      const level = getEditorLevel();
      if (!level) return;
      syncMeta();
      const data = level.serialize();
      delete data.id;
      (async () => {
        try {
          const res = await fetch('/api/levels', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
          });
          const result = await res.json();
          if (!res.ok) {
            alert('Upload failed: ' + (result.error || res.status));
          } else {
            alert(`Uploaded! Level ID: ${result.id}`);
          }
        } catch (e) {
          alert('Upload failed: ' + e.message);
        }
      })();
      break;
    }
    case 'menu': {
      if (callbacks && callbacks.onBack) callbacks.onBack();
      break;
    }
  }
}

function syncMeta() {
  const level = getEditorLevel();
  if (!level) return;
  level.name = document.getElementById('edName').value || 'Untitled';
  level.author = document.getElementById('edAuthor').value || 'Anon';
}

function refreshSelections() {
  const activeTile = getActiveTile();
  const tool = getCurrentTool();
  document.querySelectorAll('#edPalette .palette-item').forEach(el => {
    const tid = parseInt(el.dataset.tile, 10);
    if ((tool === 'paint' && tid === activeTile) || (tool === 'erase' && tid === 0)) {
      el.classList.add('selected');
    } else {
      el.classList.remove('selected');
    }
  });
  document.querySelectorAll('#edTools .tool-item').forEach(el => {
    if (el.dataset.tool === tool) el.classList.add('selected');
    else el.classList.remove('selected');
  });
}

function renderPropsPanel(entity) {
  const panel = document.getElementById('edProps');
  if (!entity) {
    panel.innerHTML = '<p class="muted">Select an entity to edit its properties.<br><br>Tip: choose "Add Platform" to create one.</p>';
    return;
  }
  if (entity.type !== 'moving_platform') {
    panel.innerHTML = `<p class="muted">Entity of type "${entity.type}" has no editable properties.</p>`;
    return;
  }
  panel.innerHTML = `
    <label>X: <input type="number" data-prop="x" value="${entity.x}" step="8"></label>
    <label>Y: <input type="number" data-prop="y" value="${entity.y}" step="8"></label>
    <label>W: <input type="number" data-prop="width" value="${entity.width}" step="8"></label>
    <label>H: <input type="number" data-prop="height" value="${entity.height}" step="8"></label>
    <label>Axis:
      <select data-prop="moveAxis">
        <option value="x" ${entity.moveAxis === 'x' ? 'selected' : ''}>x</option>
        <option value="y" ${entity.moveAxis === 'y' ? 'selected' : ''}>y</option>
      </select>
    </label>
    <label>Dist: <input type="number" data-prop="distance" value="${entity.distance}" step="8"></label>
    <label>Speed: <input type="number" data-prop="speed" value="${entity.speed}" step="0.1"></label>
    <button class="btn small" id="edDeleteEntity">Delete</button>
  `;
  panel.querySelectorAll('[data-prop]').forEach(inp => {
    inp.addEventListener('input', (e) => {
      const key = e.target.getAttribute('data-prop');
      let val = e.target.value;
      if (['x', 'y', 'width', 'height', 'distance'].includes(key)) {
        val = parseFloat(val) || 0;
      } else if (key === 'speed') {
        val = parseFloat(val) || 0;
      }
      updateEntityProperty(entity, key, val);
    });
    inp.addEventListener('change', () => commitEntityEdit());
  });
  panel.querySelector('#edDeleteEntity').addEventListener('click', () => {
    deleteSelectedEntity();
  });
}
