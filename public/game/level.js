// level.js - Level loading, tile map, entity management

import { TILE, isSolidTile } from './physics.js';

export class Level {
  constructor(data) {
    this.id = data.id || null;
    this.name = data.name || 'Untitled';
    this.author = data.author || 'Unknown';
    this.width = data.width;
    this.height = data.height;
    this.tileSize = data.tileSize || 32;
    this.spawn = { x: data.spawn.x, y: data.spawn.y };
    // Deep copy tiles so gameplay mutations (e.g. nothing currently, but safe)
    this.tiles = data.tiles.map(row => row.slice());
    // Entities (moving platforms etc)
    this.entities = (data.entities || []).map(e => ({ ...e, vx: 0, vy: 0, _origin: { x: e.x, y: e.y }, _dir: 1, _alive: true }));
    // Crumble state per tile coord (key "x,y")
    this.crumbleStates = new Map();
  }

  /** Clone: produces a fresh Level with same data (for restart) */
  clone() {
    return new Level(this.serialize());
  }

  serialize() {
    return {
      id: this.id,
      name: this.name,
      author: this.author,
      width: this.width,
      height: this.height,
      tileSize: this.tileSize,
      spawn: { x: this.spawn.x, y: this.spawn.y },
      tiles: this.tiles.map(row => row.slice()),
      entities: this.entities.map(e => ({
        type: e.type,
        x: e._origin.x, y: e._origin.y,
        width: e.width, height: e.height,
        moveAxis: e.moveAxis, distance: e.distance, speed: e.speed
      }))
    };
  }

  getTile(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    return this.tiles[y][x];
  }

  setTile(x, y, id) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.tiles[y][x] = id;
  }

  /** Is the given tile solid for collision purposes right now? (Includes crumbles in solid state.) */
  isSolidAt(x, y) {
    const id = this.getTile(x, y);
    if (isSolidTile(id)) return true;
    if (id === TILE.CRUMBLE) {
      const s = this.crumbleStates.get(`${x},${y}`);
      if (!s) return true;
      if (s.phase === 'crumbled') return false;
      return true;
    }
    return false;
  }

  /** Called when player lands on a crumble tile. */
  touchCrumble(x, y) {
    const key = `${x},${y}`;
    const s = this.crumbleStates.get(key);
    if (!s) {
      this.crumbleStates.set(key, { phase: 'solid', timer: 0, touched: true });
    } else if (s.phase === 'solid') {
      s.touched = true;
    }
  }

  /** Called every frame to update entities and crumble timers. */
  update(dtMs) {
    // Update moving platforms
    for (const e of this.entities) {
      if (e.type !== 'moving_platform') continue;
      const speed = e.speed * (1000 / 60) / 1000 * 60; // speed is per frame
      if (e.moveAxis === 'x') {
        const dx = e.speed * e._dir;
        const nextX = e.x + dx;
        if (nextX > e._origin.x + e.distance) {
          e.x = e._origin.x + e.distance;
          e._dir = -1;
          e.vx = 0;
        } else if (nextX < e._origin.x) {
          e.x = e._origin.x;
          e._dir = 1;
          e.vx = 0;
        } else {
          e.vx = dx;
          e.x = nextX;
        }
        e.vy = 0;
      } else if (e.moveAxis === 'y') {
        const dy = e.speed * e._dir;
        const nextY = e.y + dy;
        if (nextY > e._origin.y + e.distance) {
          e.y = e._origin.y + e.distance;
          e._dir = -1;
          e.vy = 0;
        } else if (nextY < e._origin.y) {
          e.y = e._origin.y;
          e._dir = 1;
          e.vy = 0;
        } else {
          e.vy = dy;
          e.y = nextY;
        }
        e.vx = 0;
      }
    }

    // Update crumble states (timings in ms)
    for (const [key, s] of this.crumbleStates) {
      if (s.phase === 'solid' && s.touched) {
        s.timer += dtMs;
        if (s.timer >= 400) {
          s.phase = 'crumbling';
          s.timer = 0;
        }
      } else if (s.phase === 'crumbling') {
        s.timer += dtMs;
        if (s.timer >= 400) { // 400ms after crumbling begins (total 800ms from touch)
          s.phase = 'crumbled';
          s.timer = 0;
        }
      } else if (s.phase === 'crumbled') {
        s.timer += dtMs;
        if (s.timer >= 3000) {
          this.crumbleStates.delete(key); // reset
        }
      }
    }
  }

  getCrumbleState(x, y) {
    return this.crumbleStates.get(`${x},${y}`) || null;
  }
}

/** Load a level JSON from a URL. */
export async function loadLevel(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load level: ${res.status}`);
  const data = await res.json();
  return new Level(data);
}

/** Create an empty level template for the editor */
export function emptyLevel({ width = 50, height = 20, tileSize = 32 } = {}) {
  const tiles = [];
  for (let r = 0; r < height; r++) {
    tiles.push(new Array(width).fill(0));
  }
  return new Level({
    id: null,
    name: 'My Level',
    author: 'Anon',
    width, height, tileSize,
    spawn: { x: 2, y: height - 4 },
    tiles,
    entities: []
  });
}
