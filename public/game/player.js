// player.js - Player state, controls, death/respawn

import {
  GRAVITY, MAX_FALL, JUMP_VELOCITY, MOVE_SPEED,
  JUMP_PAD_VELOCITY, COYOTE_FRAMES, JUMP_BUFFER_FRAMES,
  TILE, isSpikeTile, moveAndCollide, getOverlappingTiles
} from './physics.js';

export const PLAYER_W = 24;
export const PLAYER_H = 32;

export const STATE = {
  ALIVE: 'alive',
  DYING: 'dying',
  WON: 'won'
};

export class Player {
  constructor(spawn, tileSize) {
    this.tileSize = tileSize;
    this.spawnPx = { x: spawn.x * tileSize + (tileSize - PLAYER_W) / 2, y: spawn.y * tileSize + (tileSize - PLAYER_H) };
    this.reset();
    this.deaths = 0;
  }

  reset() {
    this.x = this.spawnPx.x;
    this.y = this.spawnPx.y;
    this.width = PLAYER_W;
    this.height = PLAYER_H;
    this.vx = 0;
    this.vy = 0;
    this.isGrounded = false;
    this.wasGrounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.doubleJumpAvailable = false;
    this.facing = 1;
    this.state = STATE.ALIVE;
    this.deathTimer = 0;
    this.deathScale = 1;
    this.ridingPlatform = null;
  }

  /** Respawn at spawn point (does NOT reset death count). */
  respawn() {
    const deaths = this.deaths;
    this.reset();
    this.deaths = deaths + 1;
  }

  update(input, level) {
    if (this.state === STATE.DYING) {
      this.deathTimer++;
      this.deathScale = Math.max(0, 1 - this.deathTimer / 30);
      if (this.deathTimer >= 30) {
        this.respawn();
      }
      return;
    }
    if (this.state === STATE.WON) return;

    // --- Input & horizontal velocity ---
    const left  = input.isDown('a', 'ArrowLeft');
    const right = input.isDown('d', 'ArrowRight');
    const jumpPressed = input.wasPressed(' ', 'z', 'ArrowUp');

    this.vx = 0;
    if (left) { this.vx = -MOVE_SPEED; this.facing = -1; }
    if (right) { this.vx = MOVE_SPEED; this.facing = 1; }

    // Jump buffer
    if (jumpPressed) this.jumpBufferTimer = JUMP_BUFFER_FRAMES;
    else if (this.jumpBufferTimer > 0) this.jumpBufferTimer--;

    // Coyote time
    if (this.isGrounded) this.coyoteTimer = COYOTE_FRAMES;
    else if (this.coyoteTimer > 0) this.coyoteTimer--;

    // Jump logic
    if (this.jumpBufferTimer > 0) {
      if (this.isGrounded || this.coyoteTimer > 0) {
        this.vy = JUMP_VELOCITY;
        this.jumpBufferTimer = 0;
        this.coyoteTimer = 0;
        this.doubleJumpAvailable = true;
      } else if (this.doubleJumpAvailable) {
        this.vy = JUMP_VELOCITY;
        this.jumpBufferTimer = 0;
        this.doubleJumpAvailable = false;
      }
    }

    // Gravity
    this.vy += GRAVITY;
    if (this.vy > MAX_FALL) this.vy = MAX_FALL;

    // --- Collision resolution ---
    this.wasGrounded = this.isGrounded;
    this.isGrounded = false;

    // Gather moving-platform solids for collision
    const solids = [];
    for (const e of level.entities) {
      if (e.type === 'moving_platform') {
        solids.push({
          x: e.x, y: e.y, width: e.width, height: e.height,
          vx: e.vx || 0, vy: e.vy || 0,
          ref: e
        });
      }
    }

    // Platform-carry: include platform delta in movement so collisions still resolve walls
    let carryVx = 0, carryVy = 0;
    if (this.ridingPlatform && this.ridingPlatform._alive !== false) {
      carryVx = this.ridingPlatform.vx || 0;
      carryVy = this.ridingPlatform.vy || 0;
    }
    this.ridingPlatform = null;

    // Resolve X then Y separately
    const rect = { x: this.x, y: this.y, width: this.width, height: this.height };

    // X
    let dx = this.vx + carryVx;
    const xResult = moveAndCollide(rect, dx, 0, level, solids);
    if (xResult.collidedX) this.vx = 0;

    // Y
    let dy = this.vy + carryVy;
    const yResult = moveAndCollide(rect, 0, dy, level, solids);
    if (yResult.collidedY === 'bottom') {
      // Landed on top of something
      this.isGrounded = true;
      this.doubleJumpAvailable = true;
      this.vy = 0;
      if (yResult.platform && yResult.platform.type === 'moving_platform') {
        this.ridingPlatform = yResult.platform;
      }
    } else if (yResult.collidedY === 'top') {
      this.vy = 0;
    }

    this.x = rect.x;
    this.y = rect.y;

    // --- Hazard / goal / jump pad / crumble checks ---
    const overlaps = getOverlappingTiles(rect, level);
    for (const t of overlaps) {
      if (isSpikeTile(t.id)) {
        this.die();
        return;
      }
      if (t.id === TILE.GOAL) {
        this.state = STATE.WON;
        return;
      }
      if (t.id === TILE.JUMP_PAD) {
        // Launch
        this.vy = JUMP_PAD_VELOCITY;
        this.isGrounded = false;
        this.doubleJumpAvailable = true;
      }
    }

    // Track crumble blocks player is standing on
    if (this.isGrounded) {
      // Check the tile just below player
      const footY = Math.floor((this.y + this.height) / level.tileSize);
      const leftX = Math.floor(this.x / level.tileSize);
      const rightX = Math.floor((this.x + this.width - 1) / level.tileSize);
      for (let tx = leftX; tx <= rightX; tx++) {
        const id = level.getTile(tx, footY);
        if (id === TILE.CRUMBLE) {
          level.touchCrumble(tx, footY);
        }
      }
    }

    // Fall off the bottom of world = death
    if (this.y > level.height * level.tileSize + 64) {
      this.die();
    }
  }

  die() {
    if (this.state !== STATE.ALIVE) return;
    this.state = STATE.DYING;
    this.deathTimer = 0;
    this.vx = 0;
    this.vy = 0;
  }
}
