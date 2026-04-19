// renderer.js - All canvas drawing

import { TILE } from './physics.js';
import { CANVAS_WIDTH, CANVAS_HEIGHT } from './engine.js';
import { PLAYER_W, PLAYER_H, STATE } from './player.js';

const COLORS = {
  bg: '#0d0d14',
  solid: '#4a5568',
  solidTop: '#6b7280',
  solidShadow: '#2d3748',
  spike: '#e53e3e',
  spikeDark: '#9b2c2c',
  goal: '#48bb78',
  goalGlow: '#f6e05e',
  moving: '#805ad5',
  movingTop: '#a78bfa',
  jumpPad: '#f6ad55',
  jumpPadTop: '#fbd38d',
  crumble: '#a0aec0',
  crumbleCracked: '#718096',
  player: '#ffffff',
  playerEye: '#0d0d14',
  playerDead: '#e53e3e',
  gridLine: '#1a1a28',
  gridLineBright: '#2d2d44',
  accent: '#7c6af7'
};

/** Draw the level background (solid dark with subtle grid). */
export function drawBackground(ctx) {
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

/** Draw tiles in view. camera = { x, y } in pixels (world coords shown at top-left of canvas). */
export function drawTiles(ctx, level, camera, options = {}) {
  const ts = level.tileSize;
  const startCol = Math.max(0, Math.floor(camera.x / ts));
  const endCol = Math.min(level.width - 1, Math.ceil((camera.x + CANVAS_WIDTH) / ts));
  const startRow = Math.max(0, Math.floor(camera.y / ts));
  const endRow = Math.min(level.height - 1, Math.ceil((camera.y + CANVAS_HEIGHT) / ts));

  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const id = level.tiles[r][c];
      if (id === 0) continue;
      const px = c * ts - camera.x;
      const py = r * ts - camera.y;
      drawTile(ctx, id, px, py, ts, level, c, r);
    }
  }
  // Draw editor grid if requested
  if (options.showGrid) drawGrid(ctx, level, camera, options.zoom || 1);
}

/** Draw a single tile by id. */
export function drawTile(ctx, id, px, py, size, level = null, tx = 0, ty = 0) {
  switch (id) {
    case TILE.SOLID:
      drawSolidBlock(ctx, px, py, size);
      break;
    case TILE.SPIKE_UP:
      drawSpike(ctx, px, py, size, 'up');
      break;
    case TILE.SPIKE_DOWN:
      drawSpike(ctx, px, py, size, 'down');
      break;
    case TILE.SPIKE_LEFT:
      drawSpike(ctx, px, py, size, 'left');
      break;
    case TILE.SPIKE_RIGHT:
      drawSpike(ctx, px, py, size, 'right');
      break;
    case TILE.GOAL:
      drawGoal(ctx, px, py, size);
      break;
    case TILE.JUMP_PAD:
      drawJumpPad(ctx, px, py, size);
      break;
    case TILE.CRUMBLE: {
      let state = null;
      if (level) state = level.getCrumbleState(tx, ty);
      drawCrumble(ctx, px, py, size, state);
      break;
    }
    default:
      // Unknown - render as stripe
      ctx.fillStyle = '#ff00ff';
      ctx.fillRect(px, py, size, size);
  }
}

function drawSolidBlock(ctx, x, y, s) {
  ctx.fillStyle = COLORS.solid;
  ctx.fillRect(x, y, s, s);
  // top highlight
  ctx.fillStyle = COLORS.solidTop;
  ctx.fillRect(x, y, s, 2);
  ctx.fillRect(x, y, 2, s);
  // bottom shadow
  ctx.fillStyle = COLORS.solidShadow;
  ctx.fillRect(x, y + s - 2, s, 2);
  ctx.fillRect(x + s - 2, y, 2, s);
}

function drawSpike(ctx, x, y, s, dir) {
  ctx.fillStyle = COLORS.spike;
  ctx.beginPath();
  if (dir === 'up') {
    ctx.moveTo(x, y + s);
    ctx.lineTo(x + s / 2, y);
    ctx.lineTo(x + s, y + s);
  } else if (dir === 'down') {
    ctx.moveTo(x, y);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + s / 2, y + s);
  } else if (dir === 'left') {
    ctx.moveTo(x + s, y);
    ctx.lineTo(x + s, y + s);
    ctx.lineTo(x, y + s / 2);
  } else if (dir === 'right') {
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x + s, y + s / 2);
  }
  ctx.closePath();
  ctx.fill();
  // darker inner accent
  ctx.fillStyle = COLORS.spikeDark;
  ctx.beginPath();
  if (dir === 'up') {
    ctx.moveTo(x + s / 2, y + s * 0.4);
    ctx.lineTo(x + s * 0.4, y + s);
    ctx.lineTo(x + s * 0.6, y + s);
  } else if (dir === 'down') {
    ctx.moveTo(x + s / 2, y + s * 0.6);
    ctx.lineTo(x + s * 0.4, y);
    ctx.lineTo(x + s * 0.6, y);
  } else if (dir === 'left') {
    ctx.moveTo(x + s * 0.6, y + s / 2);
    ctx.lineTo(x + s, y + s * 0.4);
    ctx.lineTo(x + s, y + s * 0.6);
  } else if (dir === 'right') {
    ctx.moveTo(x + s * 0.4, y + s / 2);
    ctx.lineTo(x, y + s * 0.4);
    ctx.lineTo(x, y + s * 0.6);
  }
  ctx.closePath();
  ctx.fill();
}

let goalFrame = 0;
function drawGoal(ctx, x, y, s) {
  goalFrame++;
  const cx = x + s / 2;
  const cy = y + s / 2;
  const pulse = 0.7 + Math.sin(goalFrame * 0.12) * 0.3;
  // Glow
  ctx.save();
  ctx.shadowColor = COLORS.goalGlow;
  ctx.shadowBlur = 18 * pulse;
  ctx.fillStyle = COLORS.goalGlow;
  // 5-point star
  const outer = s * 0.45;
  const inner = s * 0.2;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 - Math.PI / 2 + goalFrame * 0.02;
    const r = i % 2 === 0 ? outer : inner;
    const px = cx + Math.cos(ang) * r;
    const py = cy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // inner accent
  ctx.fillStyle = '#fff59d';
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawJumpPad(ctx, x, y, s) {
  ctx.fillStyle = COLORS.jumpPad;
  ctx.fillRect(x + 2, y + s * 0.5, s - 4, s * 0.5 - 2);
  ctx.fillStyle = COLORS.jumpPadTop;
  ctx.fillRect(x + 2, y + s * 0.5, s - 4, 4);
  // Arrow up
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x + s / 2, y + 4);
  ctx.lineTo(x + s * 0.3, y + s * 0.45);
  ctx.lineTo(x + s * 0.7, y + s * 0.45);
  ctx.closePath();
  ctx.fill();
}

function drawCrumble(ctx, x, y, s, state) {
  let phase = 'solid';
  let flicker = 0;
  if (state) {
    phase = state.phase;
    flicker = state.timer / (phase === 'crumbling' ? 400 : 400);
  }
  if (phase === 'crumbled') {
    // draw ghost outline
    ctx.strokeStyle = 'rgba(160, 174, 192, 0.3)';
    ctx.strokeRect(x + 2, y + 2, s - 4, s - 4);
    return;
  }
  ctx.fillStyle = phase === 'crumbling' ? COLORS.crumbleCracked : COLORS.crumble;
  ctx.fillRect(x, y, s, s);
  // Highlight / shadow
  ctx.fillStyle = '#cbd5e0';
  ctx.fillRect(x, y, s, 2);
  ctx.fillStyle = '#718096';
  ctx.fillRect(x, y + s - 2, s, 2);
  // Cracks
  ctx.strokeStyle = '#2d3748';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (phase === 'crumbling' && flicker > 0.3) {
    // more cracks as it crumbles
    ctx.moveTo(x + s * 0.2, y + 2);
    ctx.lineTo(x + s * 0.4, y + s * 0.6);
    ctx.lineTo(x + s * 0.7, y + s * 0.4);
    ctx.lineTo(x + s - 2, y + s * 0.8);
  } else {
    ctx.moveTo(x + s * 0.3, y + 4);
    ctx.lineTo(x + s * 0.5, y + s * 0.5);
  }
  ctx.stroke();
}

/** Draw moving platform and other entities. */
export function drawEntities(ctx, level, camera) {
  for (const e of level.entities) {
    if (e.type === 'moving_platform') {
      const px = e.x - camera.x;
      const py = e.y - camera.y;
      ctx.fillStyle = COLORS.moving;
      ctx.fillRect(px, py, e.width, e.height);
      ctx.fillStyle = COLORS.movingTop;
      ctx.fillRect(px, py, e.width, 3);
      ctx.fillStyle = 'rgba(45, 55, 72, 0.6)';
      ctx.fillRect(px, py + e.height - 2, e.width, 2);
    }
  }
}

/** Draw the player. */
export function drawPlayer(ctx, player, camera) {
  if (player.state === STATE.WON) return;
  const px = player.x - camera.x;
  const py = player.y - camera.y;

  if (player.state === STATE.DYING) {
    // shrinking red block
    const cx = px + PLAYER_W / 2;
    const cy = py + PLAYER_H / 2;
    const w = PLAYER_W * player.deathScale;
    const h = PLAYER_H * player.deathScale;
    ctx.fillStyle = COLORS.playerDead;
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
    return;
  }

  ctx.fillStyle = COLORS.player;
  ctx.fillRect(px, py, PLAYER_W, PLAYER_H);
  // eyes - facing direction
  ctx.fillStyle = COLORS.playerEye;
  const eyeY = py + 10;
  if (player.facing > 0) {
    ctx.fillRect(px + 10, eyeY, 3, 4);
    ctx.fillRect(px + 17, eyeY, 3, 4);
  } else {
    ctx.fillRect(px + 4, eyeY, 3, 4);
    ctx.fillRect(px + 11, eyeY, 3, 4);
  }
}

/** Red death flash overlay. Pass a 'frames' counter; 0 == no flash. */
export function drawDeathFlash(ctx, frames) {
  if (frames <= 0 || frames > 3) return;
  ctx.fillStyle = 'rgba(229, 62, 62, 0.4)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
}

/** Draw the editor grid overlay. */
function drawGrid(ctx, level, camera, zoom = 1) {
  const ts = level.tileSize;
  ctx.save();
  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 1;
  const startCol = Math.floor(camera.x / ts);
  const endCol = Math.ceil((camera.x + CANVAS_WIDTH) / ts);
  const startRow = Math.floor(camera.y / ts);
  const endRow = Math.ceil((camera.y + CANVAS_HEIGHT) / ts);
  ctx.beginPath();
  for (let c = startCol; c <= endCol; c++) {
    const px = c * ts - camera.x;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, CANVAS_HEIGHT);
  }
  for (let r = startRow; r <= endRow; r++) {
    const py = r * ts - camera.y;
    ctx.moveTo(0, py);
    ctx.lineTo(CANVAS_WIDTH, py);
  }
  ctx.stroke();
  // Level bounds
  ctx.strokeStyle = COLORS.gridLineBright;
  ctx.lineWidth = 2;
  ctx.strokeRect(-camera.x, -camera.y, level.width * ts, level.height * ts);
  ctx.restore();
}

/** Draw hover cell highlight in editor. */
export function drawHoverCell(ctx, level, camera, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= level.width || ty >= level.height) return;
  const ts = level.tileSize;
  ctx.save();
  ctx.strokeStyle = '#7c6af7';
  ctx.fillStyle = 'rgba(124, 106, 247, 0.2)';
  ctx.lineWidth = 1;
  const px = tx * ts - camera.x;
  const py = ty * ts - camera.y;
  ctx.fillRect(px, py, ts, ts);
  ctx.strokeRect(px + 0.5, py + 0.5, ts - 1, ts - 1);
  ctx.restore();
}

/** Draw the spawn marker (editor). */
export function drawSpawnMarker(ctx, level, camera) {
  const ts = level.tileSize;
  const px = level.spawn.x * ts - camera.x;
  const py = level.spawn.y * ts - camera.y;
  ctx.save();
  ctx.strokeStyle = '#48bb78';
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 2, py + 2, ts - 4, ts - 4);
  ctx.fillStyle = '#48bb78';
  ctx.font = 'bold 11px "Courier New"';
  ctx.textAlign = 'center';
  ctx.fillText('S', px + ts / 2, py + ts / 2 + 4);
  ctx.restore();
}

/** Draw entities in editor with selection outline. */
export function drawEditorEntities(ctx, level, camera, selectedEntity = null) {
  for (const e of level.entities) {
    if (e.type === 'moving_platform') {
      const px = e.x - camera.x;
      const py = e.y - camera.y;
      ctx.fillStyle = COLORS.moving;
      ctx.fillRect(px, py, e.width, e.height);
      ctx.fillStyle = COLORS.movingTop;
      ctx.fillRect(px, py, e.width, 3);
      // show travel range
      ctx.strokeStyle = 'rgba(128, 90, 213, 0.4)';
      ctx.setLineDash([4, 4]);
      if (e.moveAxis === 'x') {
        ctx.strokeRect(e._origin.x - camera.x, e._origin.y - camera.y, e.width + e.distance, e.height);
      } else {
        ctx.strokeRect(e._origin.x - camera.x, e._origin.y - camera.y, e.width, e.height + e.distance);
      }
      ctx.setLineDash([]);
      // selection
      if (selectedEntity === e) {
        ctx.strokeStyle = '#7c6af7';
        ctx.lineWidth = 2;
        ctx.strokeRect(px - 2, py - 2, e.width + 4, e.height + 4);
      }
    }
  }
}

// ----------------------------------------------------------------
// Title screen parallax stars
// ----------------------------------------------------------------

export class StarField {
  constructor() {
    this.layers = [
      this._makeStars(40, 0.2, 1),
      this._makeStars(30, 0.5, 2),
      this._makeStars(20, 1.0, 3),
    ];
  }
  _makeStars(count, speed, size) {
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * CANVAS_WIDTH,
        y: Math.random() * CANVAS_HEIGHT,
        size, speed,
        brightness: 0.4 + Math.random() * 0.6
      });
    }
    return stars;
  }
  update() {
    for (const layer of this.layers) {
      for (const s of layer) {
        s.x += s.speed;
        if (s.x > CANVAS_WIDTH + 2) s.x = -2;
      }
    }
  }
  draw(ctx) {
    drawBackground(ctx);
    for (const layer of this.layers) {
      for (const s of layer) {
        ctx.fillStyle = `rgba(255, 255, 255, ${s.brightness})`;
        ctx.fillRect(Math.floor(s.x), Math.floor(s.y), s.size, s.size);
      }
    }
  }
}
