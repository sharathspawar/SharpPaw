// Turns raw mouse movement into the few numbers the brain needs.
// Used by both the web page (main.js) and the desktop (extension.js).

const TRAIL_MS = 900;  // history kept for shake detection
const SPEED_MS = 90;   // window used for speed
const DRAG_PX = 8;     // movement with the button down that counts as a drag

export class MouseInput {
  constructor(x, y, now) {
    this.x = x;
    this.y = y;
    this.trail = [];
    this.pressed = null;
    this.down = null; // where and when the left button went down
    this.dragging = false;
    this.lastEvent = now;
  }

  move(x, y, now) {
    this.x = x;
    this.y = y;
    this.trail.push({ x, y, t: now });
    if (this.down && Math.hypot(x - this.down.x, y - this.down.y) > DRAG_PX) this.dragging = true;
    this.lastEvent = now;
  }

  press(button, now) {
    this.pressed = button;
    if (button === 'left') this.down = { x: this.x, y: this.y, t: now };
    this.lastEvent = now;
  }

  /** The left button came up. */
  release(now) {
    this.down = null;
    this.dragging = false;
    this.lastEvent = now;
  }

  /** Call once per frame. Hands over a click exactly once. */
  read(now) {
    while (this.trail.length && now - this.trail[0].t > TRAIL_MS) this.trail.shift();

    const recent = this.trail.filter((p) => now - p.t <= SPEED_MS);
    let distance = 0;
    for (let i = 1; i < recent.length; i++) {
      distance += Math.hypot(recent[i].x - recent[i - 1].x, recent[i].y - recent[i - 1].y);
    }
    const pressed = this.pressed;
    this.pressed = null;
    return {
      speed: distance / (SPEED_MS / 1000),
      idleMs: now - this.lastEvent,
      pressed,
      heldMs: this.down ? now - this.down.t : 0,
      dragging: this.dragging,
      trail: this.trail.slice(),
    };
  }
}
