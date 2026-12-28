// Plays one action at a time and blends smoothly from the last one.

import { ACTIONS, STAND } from './actions.js';

const BLEND_S = 0.13;
const TURN_RATE = 14; // higher = turns to a new direction faster
const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);

export class Player {
  constructor(name = 'idle', heading = 0.9) {
    this.name = name;
    this.time = 0;
    this.heading = heading;
    this.from = null;
    this.pose = { ...STAND };
  }

  /** What the brain is told about the action playing now. */
  get current() {
    const a = ACTIONS[this.name];
    return { name: this.name, oneShot: !a.loop, done: !a.loop && this.time >= a.dur };
  }

  play(name) {
    // Not Object.hasOwn: Ubuntu 22.04's JavaScript engine does not have it.
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) throw new Error(`Unknown action: ${JSON.stringify(name)}`);
    if (name === this.name && !this.current.done) return;
    this.from = { ...this.pose, spin: wrap(this.pose.spin) };
    this.name = name;
    this.time = 0;
  }

  /** heading: where it is walking. side: -1 left of the laser, 1 right of it. */
  update(dt, heading, side = -1) {
    const a = ACTIONS[this.name];
    this.time += dt;
    const p = a.loop ? (this.time / a.dur) % 1 : Math.min(1, this.time / a.dur);
    const target = a.pose(p, side);

    const k = Math.min(1, this.time / BLEND_S);
    if (this.from && k < 1) {
      for (const key in target) target[key] = this.from[key] + (target[key] - this.from[key]) * k;
    }
    this.pose = target;

    let goal = heading, rate = TURN_RATE;
    if (a.turn) {
      goal = a.turn(p, side); // the action steers by itself
      rate *= 3;
    } else if (a.face !== undefined) {
      // Look towards the laser, and enough towards the viewer to see the face.
      goal = side < 0 || a.oneWay ? a.face : Math.PI - a.face;
    }
    this.heading = wrap(this.heading + wrap(goal - this.heading) * (1 - Math.exp(-rate * dt)));
  }
}
