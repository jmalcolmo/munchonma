// physics.js - AABB collision, gravity, movement resolution

export const GRAVITY = 0.5;
export const MAX_FALL = 12;
export const JUMP_VELOCITY = -11;
export const MOVE_SPEED = 4;
export const JUMP_PAD_VELOCITY = -18;
export const COYOTE_FRAMES = 6;
export const JUMP_BUFFER_FRAMES = 8;

export const TILE = {
  EMPTY: 0,
  SOLID: 1,
  SPIKE_UP: 2,
  SPIKE_DOWN: 3,
  SPIKE_LEFT: 4,
  SPIKE_RIGHT: 5,
  GOAL: 6,
  MOVING: 7,    // not a tile, kept for id mapping; entities instead
  JUMP_PAD: 8,
  CRUMBLE: 9,
};

export function isSpikeTile(id) {
  return id === TILE.SPIKE_UP || id === TILE.SPIKE_DOWN
      || id === TILE.SPIKE_LEFT || id === TILE.SPIKE_RIGHT;
}

export function isSolidTile(id) {
  return id === TILE.SOLID;
}

/** Axis-aligned rect intersects. */
export function aabb(a, b) {
  return a.x < b.x + b.width
      && a.x + a.width > b.x
      && a.y < b.y + b.height
      && a.y + a.height > b.y;
}

/**
 * Resolve one-axis movement against solid tiles and moving-platform entities.
 * Returns { collided: bool, side: 'top'|'bottom'|'left'|'right'|null, platform: entity|null }
 *
 * Moves entity by dx (or dy) one axis at a time. The caller must call this twice
 * (first X, then Y) to get proper AABB resolution.
 */
export function moveAndCollide(rect, dx, dy, level, solids /* array of {x,y,width,height,ref?} */) {
  const result = { collidedX: null, collidedY: null, platform: null };

  // Move X
  rect.x += dx;
  if (dx !== 0) {
    // Check tile grid
    const hitX = collideAABBWithTiles(rect, level, 'x', dx);
    if (hitX) {
      if (dx > 0) rect.x = hitX.tileX * level.tileSize - rect.width;
      else        rect.x = (hitX.tileX + 1) * level.tileSize;
      result.collidedX = dx > 0 ? 'right' : 'left';
    } else {
      // Check solid entities (moving platforms)
      for (const s of solids) {
        if (aabb(rect, s)) {
          if (dx > 0) rect.x = s.x - rect.width;
          else        rect.x = s.x + s.width;
          result.collidedX = dx > 0 ? 'right' : 'left';
          result.platform = s.ref || s;
          break;
        }
      }
    }
  }

  // Move Y
  rect.y += dy;
  if (dy !== 0) {
    const hitY = collideAABBWithTiles(rect, level, 'y', dy);
    if (hitY) {
      if (dy > 0) rect.y = hitY.tileY * level.tileSize - rect.height;
      else        rect.y = (hitY.tileY + 1) * level.tileSize;
      result.collidedY = dy > 0 ? 'bottom' : 'top';
    } else {
      for (const s of solids) {
        if (aabb(rect, s)) {
          if (dy > 0) rect.y = s.y - rect.height;
          else        rect.y = s.y + s.height;
          result.collidedY = dy > 0 ? 'bottom' : 'top';
          result.platform = s.ref || s;
          break;
        }
      }
    }
  }

  return result;
}

/**
 * Check which solid tiles the rect overlaps. If dx>0 (moving right) we stop at the leftmost
 * overlapped column; if dx<0 at the rightmost; similar for y.
 */
function collideAABBWithTiles(rect, level, axis, delta) {
  const ts = level.tileSize;
  const left = Math.floor(rect.x / ts);
  const right = Math.floor((rect.x + rect.width - 1) / ts);
  const top = Math.floor(rect.y / ts);
  const bottom = Math.floor((rect.y + rect.height - 1) / ts);

  let bestHit = null;

  for (let ty = top; ty <= bottom; ty++) {
    for (let tx = left; tx <= right; tx++) {
      if (!level.isSolidAt(tx, ty)) continue;
      if (axis === 'x') {
        if (delta > 0) {
          // moving right - pick smallest tx
          if (bestHit === null || tx < bestHit.tileX) bestHit = { tileX: tx, tileY: ty };
        } else {
          if (bestHit === null || tx > bestHit.tileX) bestHit = { tileX: tx, tileY: ty };
        }
      } else {
        if (delta > 0) {
          if (bestHit === null || ty < bestHit.tileY) bestHit = { tileX: tx, tileY: ty };
        } else {
          if (bestHit === null || ty > bestHit.tileY) bestHit = { tileX: tx, tileY: ty };
        }
      }
    }
  }
  return bestHit;
}

/** Returns list of tile types the rect is overlapping (for hazard/goal/padded tiles). */
export function getOverlappingTiles(rect, level) {
  const ts = level.tileSize;
  const left = Math.floor(rect.x / ts);
  const right = Math.floor((rect.x + rect.width - 1) / ts);
  const top = Math.floor(rect.y / ts);
  const bottom = Math.floor((rect.y + rect.height - 1) / ts);
  const out = [];
  for (let ty = top; ty <= bottom; ty++) {
    for (let tx = left; tx <= right; tx++) {
      const id = level.getTile(tx, ty);
      if (id !== 0) out.push({ tx, ty, id });
    }
  }
  return out;
}
