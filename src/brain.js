// THE BRAIN. Everything else (drawing, animation, mouse reading) calls these two
// functions once per frame, about 60 times a second.

// Limits. Change a number, save, and watch the kitten.
const WALK_DISTANCE = 12;     // px behind the laser before it bothers to follow
const RUN_DISTANCE = 160;     // starts running when this far behind...
const KEEP_RUNNING = 80;      // ...and runs until it is this close
const CUDDLE_AFTER = 500;     // ms of holding the button still
const CHASE_AFTER = 2500;     // ms of rest: chase the ball
const SIT_AFTER = 10000;      // ms of rest: tired, sit down
const SLEEP_AFTER = 25000;    // ms of rest: fall asleep

const MIN_SWING = 12;         // px: a smaller back-and-forth is just hand tremble
const WIDE_SWING = 70;        // px: wide enough to be a zig-zag, not a small shake
const HARD_SPEED = 2500;      // px/s: a wide shake this fast makes it dizzy

/**
 * Follow one axis and count how often the movement turns round.
 * `extreme` is the furthest point of the current swing. Only when the mouse has
 * come back MIN_SWING from it do we call it a turn.
 */
function countTurns(values) {
  let start = values[0], extreme = start, direction = 0, turns = 0, total = 0;
  for (const v of values) {
    if (direction === 0) {
      if (Math.abs(v - start) >= MIN_SWING) { direction = Math.sign(v - start); extreme = v; }
    } else if ((v - extreme) * direction > 0) {
      extreme = v; // still going the same way
    } else if (Math.abs(v - extreme) >= MIN_SWING) {
      turns++;
      total += Math.abs(extreme - start);
      start = extreme;
      extreme = v;
      direction = -direction;
    }
  }
  return { turns, width: turns ? total / turns : 0 };
}

/**
 * Is the mouse being shaken or zig-zagged?
 *
 * Speed alone cannot tell: a fast straight move is just as quick as a shake.
 * What differs is turning round, so we count turns, left-right and up-down.
 *
 * @param {{x:number, y:number, t:number}[]} trail
 *   Mouse positions from the last 900 ms, oldest first. x, y in pixels, t in ms.
 * @returns {'none'|'gentle'|'zigzag'|'hard'}
 */
export function measureShake(trail) {
  if (trail.length < 3) return 'none';
  const across = countTurns(trail.map((p) => p.x));
  const down = countTurns(trail.map((p) => p.y));
  const { turns, width } = across.turns >= down.turns ? across : down;

  if (width < WIDE_SWING) return turns >= 3 ? 'gentle' : 'none';

  let path = 0;
  for (let i = 1; i < trail.length; i++) {
    path += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y);
  }
  const speed = path / ((trail[trail.length - 1].t - trail[0].t) / 1000);
  if (turns >= 4 && speed > HARD_SPEED) return 'hard';
  return turns >= 2 ? 'zigzag' : 'none';
}

/**
 * Pick the one action the kitten should be doing right now.
 *
 * The order of the checks IS the priority: the first one that matches wins.
 *
 * @param {object} input
 * @param {number} input.distance  How far the kitten is from its spot beside the laser, in pixels.
 * @param {number} input.speed     Mouse speed in pixels per second (0 = still).
 * @param {number} input.idleMs    Time since the last move or click, in ms.
 * @param {'left'|'middle'|'right'|null} input.pressed
 *   Button pressed since the last frame. It is set for ONE frame, then null.
 * @param {number} input.heldMs    How long the left button has been down (0 = up).
 * @param {boolean} input.dragging Left button is down and the mouse has moved.
 * @param {'none'|'gentle'|'zigzag'|'hard'} input.shake   What measureShake returned.
 * @param {{name:string, oneShot:boolean, done:boolean}} input.current
 *   The action playing now. oneShot: plays once (paws, hop, drop...) instead of
 *   looping. done: a one-shot that has reached its end.
 * @returns {string} A name from ACTIONS in actions.js. Returning the name
 *   already playing lets it carry on.
 */
export function chooseAction({ distance, idleMs, pressed, heldMs, dragging, shake, current }) {
  const busy = current.oneShot && !current.done;

  // 1. A dizzy kitten can do nothing else until it is back on its feet.
  if (busy && current.name === 'dizzy') return 'dizzy';

  // 2. Grab and drop. There is no "released" signal: we know the button was let
  //    go because we were grabbing a moment ago and are not dragging any more.
  if (dragging) return 'grab';
  if (current.name === 'grab') return 'drop';

  // 3. New events beat whatever is playing.
  if (shake === 'hard') return 'dizzy';
  if (pressed) return { left: 'pawLeft', right: 'pawRight', middle: 'bothPaws' }[pressed];

  // 4. `pressed` lasts one frame, so this line is what lets a paw swipe finish.
  //    Catching is the exception: the kitten lets go if the laser runs off.
  if (busy && current.name !== 'catch') return current.name;

  if (heldMs > CUDDLE_AFTER) return 'cuddle';
  if (shake === 'zigzag') return 'hop';
  if (shake === 'gentle') return 'purr';

  // 5. Follow the laser. Starting and stopping use different distances, so the
  //    kitten does not flicker between two actions near a limit.
  const following = ['walk', 'run', 'hop'].includes(current.name);
  const slack = following ? 3 : current.name === 'catch' ? 30 : WALK_DISTANCE;
  if (distance > slack) {
    return distance > (current.name === 'run' ? KEEP_RUNNING : RUN_DISTANCE) ? 'run' : 'walk';
  }

  // 6. It was following and is now close enough: got it!
  if (following || (busy && current.name === 'catch')) return 'catch';

  // 7. Resting, longest wait first.
  if (idleMs > SLEEP_AFTER) return 'sleep';
  if (idleMs > SIT_AFTER) return 'sit';
  if (idleMs > CHASE_AFTER) return 'chase';
  return 'idle';
}
