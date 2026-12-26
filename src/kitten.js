// The kitten as a whole: reads the mouse, runs after the laser, plays actions.
// Shared by the web page (main.js) and the desktop (extension.js).

import { ACTIONS } from './actions.js';
import { GROUND } from './cat.js';
import { MouseInput } from './input.js';
import { Player } from './player.js';

export const SCALE = 1.2;     // size of the kitten
const CATCH_UP = 5;           // follows at (distance x this) px/s: lower = lazier
const TOP_SPEED = 900;        // px/s, slower than a quick hand
const BESIDE = 24, ABOVE = 5; // its spot: next to the laser, never on top of it

export class Kitten {
  constructor(x, y, now) {
    this.mouse = new MouseInput(x, y, now);
    this.player = new Player();
    this.side = -1; // -1: stands left of the laser, 1: right of it
    this.x = x - BESIDE;
    this.y = y - ABOVE;
    this.facing = 0.6;
  }

  get spot() { return { x: this.mouse.x + this.side * BESIDE, y: this.mouse.y - ABOVE }; }
  get distance() { return Math.hypot(this.spot.x - this.x, this.spot.y - this.y); }

  /** Everything the brain gets, except `shake`. Call once per frame. */
  read(now) {
    return { ...this.mouse.read(now), distance: this.distance, current: this.player.current };
  }

  play(name) {
    const before = this.player.name;
    this.player.play(name);
    if (before === name) return;
    // Leaving the ball chase: carry on from where it ran to, do not jump back.
    const from = this.player.from;
    this.x += from.offX * SCALE;
    this.y += from.offY * GROUND * SCALE;
    from.offX = from.offY = 0;
  }

  update(dt, screenWidth) {
    const action = ACTIONS[this.player.name];
    const laser = this.mouse;
    // Come from whichever side it is on, but not from off the screen.
    if (this.x - laser.x > 40) this.side = 1;
    else if (this.x - laser.x < -40) this.side = -1;
    if (laser.x < 60) this.side = 1;
    else if (laser.x > screenWidth - 60) this.side = -1;

    const { x, y } = this.spot;
    const dx = x - this.x, dy = y - this.y, distance = Math.hypot(dx, dy);
    if (distance > 0.5 && !action.stay) {
      const eager = action.eager ?? 1;
      const speed = Math.max(60, Math.min(TOP_SPEED * eager, distance * CATCH_UP * eager));
      const k = Math.min(1, (speed * dt) / distance);
      this.x += dx * k;
      this.y += dy * k;
      if (distance > 4) this.facing = Math.atan2(dy, dx);
    }
    this.player.update(dt, this.facing, this.side);
  }
}
