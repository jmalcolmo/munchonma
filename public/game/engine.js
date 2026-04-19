// engine.js - Game loop, input manager, canvas setup

export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 500;
export const TILE_SIZE = 32;
export const FIXED_DT = 1000 / 60; // 60fps fixed step

export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.pressed = new Set();   // edge: pressed this frame
    this.released = new Set();  // edge: released this frame
    this.mouse = {
      x: 0, y: 0,
      left: false, right: false, middle: false,
      leftPressed: false, rightPressed: false, middlePressed: false,
      leftReleased: false, rightReleased: false, middleReleased: false,
      wheel: 0
    };
    this._pendingPressed = new Set();
    this._pendingReleased = new Set();
    this._mouseEdges = {
      leftPressed: false, rightPressed: false, middlePressed: false,
      leftReleased: false, rightReleased: false, middleReleased: false,
      wheel: 0
    };

    this._target = target;
    this._onKeydown = (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (!this.keys.has(k)) this._pendingPressed.add(k);
      this.keys.add(k);
      // Prevent default scroll for space/arrows when canvas is interactive
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
      }
    };
    this._onKeyup = (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      this.keys.delete(k);
      this._pendingReleased.add(k);
    };
    target.addEventListener('keydown', this._onKeydown);
    target.addEventListener('keyup', this._onKeyup);
  }

  /** Bind to a specific canvas for mouse events */
  bindCanvas(canvas) {
    this._canvas = canvas;
    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
    });
    canvas.addEventListener('mousedown', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - rect.left;
      this.mouse.y = e.clientY - rect.top;
      if (e.button === 0) { this.mouse.left = true; this._mouseEdges.leftPressed = true; }
      if (e.button === 1) { this.mouse.middle = true; this._mouseEdges.middlePressed = true; e.preventDefault(); }
      if (e.button === 2) { this.mouse.right = true; this._mouseEdges.rightPressed = true; }
    });
    canvas.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouse.left = false; this._mouseEdges.leftReleased = true; }
      if (e.button === 1) { this.mouse.middle = false; this._mouseEdges.middleReleased = true; }
      if (e.button === 2) { this.mouse.right = false; this._mouseEdges.rightReleased = true; }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this._mouseEdges.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('mouseleave', () => {
      this.mouse.left = false;
      this.mouse.right = false;
      this.mouse.middle = false;
    });
  }

  /** Call once per frame BEFORE reading pressed/released/wheel */
  beginFrame() {
    this.pressed = this._pendingPressed;
    this.released = this._pendingReleased;
    this._pendingPressed = new Set();
    this._pendingReleased = new Set();

    this.mouse.leftPressed = this._mouseEdges.leftPressed;
    this.mouse.rightPressed = this._mouseEdges.rightPressed;
    this.mouse.middlePressed = this._mouseEdges.middlePressed;
    this.mouse.leftReleased = this._mouseEdges.leftReleased;
    this.mouse.rightReleased = this._mouseEdges.rightReleased;
    this.mouse.middleReleased = this._mouseEdges.middleReleased;
    this.mouse.wheel = this._mouseEdges.wheel;
    this._mouseEdges = {
      leftPressed: false, rightPressed: false, middlePressed: false,
      leftReleased: false, rightReleased: false, middleReleased: false,
      wheel: 0
    };
  }

  isDown(...keys) {
    for (const k of keys) {
      if (this.keys.has(k)) return true;
    }
    return false;
  }

  wasPressed(...keys) {
    for (const k of keys) {
      if (this.pressed.has(k)) return true;
    }
    return false;
  }

  /** Clear all key state (e.g. when switching screens) */
  clearKeys() {
    this.keys.clear();
    this._pendingPressed.clear();
    this._pendingReleased.clear();
  }
}

/** Fixed-step game loop. update() runs at 60hz, render() each animation frame. */
export class Loop {
  constructor({ update, render }) {
    this.update = update;
    this.render = render;
    this._running = false;
    this._accum = 0;
    this._last = 0;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._last = performance.now();
    const tick = (now) => {
      if (!this._running) return;
      const dt = Math.min(now - this._last, 100); // clamp (no death spiral)
      this._last = now;
      this._accum += dt;
      // Fixed timestep updates
      let steps = 0;
      while (this._accum >= FIXED_DT && steps < 5) {
        this.update(FIXED_DT);
        this._accum -= FIXED_DT;
        steps++;
      }
      if (steps >= 5) this._accum = 0; // drop extras
      this.render();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  stop() {
    this._running = false;
  }
}

/** Create canvas context once. */
export function getContext() {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}
