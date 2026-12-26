// What the brain must do. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS } from '../src/actions.js';
import { measureShake, chooseAction } from '../src/brain.js';
import { MouseInput } from '../src/input.js';
import { Kitten } from '../src/kitten.js';

const playing = (name, oneShot = false, done = false) => ({ name, oneShot, done });
const input = (over = {}) => ({ distance: 0, speed: 0, idleMs: 0, pressed: null, heldMs: 0, dragging: false, shake: 'none', current: playing('idle'), ...over });
const check = (title, over, expected) => test(title, () => assert.equal(chooseAction(input(over)), expected));

check('just stopped: idle', { idleMs: 200 }, 'idle');
check('laser a bit away: walk', { distance: 60 }, 'walk');
check('laser far away: run', { distance: 400 }, 'run');
check('laser moved a hair: stay put', { distance: 6 }, 'idle');
check('reached the laser: catch it', { distance: 2, current: playing('walk') }, 'catch');
check('keeps holding the laser', { distance: 2, current: playing('catch', true) }, 'catch');
check('laser escapes: let go and run after it', { distance: 300, current: playing('catch', true) }, 'run');
check('after the catch: idle', { idleMs: 900, current: playing('catch', true, true) }, 'idle');
check('still for 5 s: chase the ball', { idleMs: 5000 }, 'chase');
check('still for 15 s: sit', { idleMs: 15000, current: playing('chase') }, 'sit');
check('moving stops the chase', { distance: 60, current: playing('chase') }, 'walk');
check('still for 30 s: sleep', { idleMs: 30000, current: playing('sit') }, 'sleep');
check('moving wakes a sleeping kitten', { distance: 60, current: playing('sleep') }, 'walk');
check('left click', { pressed: 'left' }, 'pawLeft');
check('right click', { pressed: 'right' }, 'pawRight');
check('middle click', { pressed: 'middle' }, 'bothPaws');
check('a click wins over running', { distance: 400, pressed: 'left', current: playing('run') }, 'pawLeft');
check('a paw swipe is not cut short by moving', { distance: 60, current: playing('pawLeft', true) }, 'pawLeft');
check('a finished paw swipe goes back to walking', { distance: 60, current: playing('pawLeft', true, true) }, 'walk');
check('gentle shake: purr', { speed: 900, shake: 'gentle' }, 'purr');
check('zig-zag: hop', { distance: 90, shake: 'zigzag', current: playing('run') }, 'hop');
check('zig-zag beats catching', { shake: 'zigzag', current: playing('catch', true) }, 'hop');
check('hard shake: dizzy', { speed: 4000, shake: 'hard' }, 'dizzy');
check('dizzy plays to the end', { distance: 200, current: playing('dizzy', true) }, 'dizzy');

check('hold and move: grab', { speed: 300, heldMs: 200, dragging: true, current: playing('pawLeft', true) }, 'grab');
check('a pause while dragging keeps hold', { heldMs: 9000, idleMs: 8000, dragging: true, current: playing('grab') }, 'grab');
check('let go: drop', { current: playing('grab') }, 'drop');
check('drop plays to the end', { distance: 60, current: playing('drop', true) }, 'drop');
check('after the drop, back to normal', { idleMs: 900, current: playing('drop', true, true) }, 'idle');
check('hold still: cuddle', { heldMs: 1500, idleMs: 1500, current: playing('pawLeft', true, true) }, 'cuddle');
check('moving out of a cuddle grabs', { speed: 100, heldMs: 2000, dragging: true, current: playing('cuddle') }, 'grab');
check('distance between the two limits keeps running', { distance: 120, current: playing('run') }, 'run');
check('distance between the two limits keeps walking', { distance: 120, current: playing('walk') }, 'walk');

test('mouse: press, move, release', () => {
  const m = new MouseInput(100, 100, 0);
  m.press('left', 10);
  m.move(103, 100, 20);
  let r = m.read(30);
  assert.deepEqual([r.pressed, r.heldMs, r.dragging], ['left', 20, false]);
  m.move(120, 100, 40);
  r = m.read(50);
  assert.deepEqual([r.pressed, r.dragging], [null, true]);
  m.release(60);
  r = m.read(70);
  assert.deepEqual([r.heldMs, r.dragging], [0, false]);
});

test('every action gives a complete pose with real numbers', () => {
  const keys = Object.keys(ACTIONS.idle.pose(0)).sort();
  for (const [name, a] of Object.entries(ACTIONS)) {
    for (let p = 0; p <= 1; p += 0.05) {
      const pose = a.pose(p, -1);
      assert.deepEqual(Object.keys(pose).sort(), keys, name);
      assert.ok(Object.values(pose).every(Number.isFinite), `${name} at ${p}`);
    }
  }
});

// 600 ms of mouse movement, one point every 16 ms. f gets seconds, returns x and y.
const path = (f) => Array.from({ length: 38 }, (_, i) => ({ ...f((i * 16) / 1000), t: 1000 + i * 16 }));
const wiggle = (width, perSecond) => path((s) => ({ x: 500 + (width / 2) * Math.sin(s * perSecond * 2 * Math.PI), y: 300 }));
const shake = (title, trail, expected) => test(title, () => assert.equal(measureShake(trail), expected));

shake('no movement is not a shake', [], 'none');
shake('one point is not a shake', [{ x: 5, y: 5, t: 1 }], 'none');
shake('a fast straight move is not a shake', path((s) => ({ x: 100 + s * 2500, y: 300 })), 'none');
shake('there and back once is not a shake', path((s) => ({ x: 100 + 800 * Math.sin((s / 0.6) * Math.PI), y: 300 })), 'none');
shake('a tiny hand tremble is not a shake', wiggle(3, 6), 'none');
shake('short quick wiggle is gentle', wiggle(60, 5), 'gentle');
shake('wide quick wiggle is hard', wiggle(400, 5), 'hard');
shake('wide, slower zig-zag', path((s) => ({ x: 500 + 90 * Math.sin(s * 2.5 * 2 * Math.PI), y: 300 })), 'zigzag');
shake('zig-zag while travelling', path((s) => ({ x: 100 + s * 700, y: 300 + 80 * Math.sin(s * 3 * 2 * Math.PI) })), 'zigzag');
shake('shaking up and down counts too', wiggle(400, 5).map((p) => ({ x: p.y, y: p.x, t: p.t })), 'hard');

test('the kitten lags behind the laser, then stops beside it, not on it', () => {
  const k = new Kitten(100, 300, 0);
  k.mouse.move(700, 300, 0);
  k.play('run');
  for (let i = 0; i < 12; i++) k.update(1 / 60, 1920);
  assert.ok(k.x < 400, `after 0.2 s it is still well behind (${k.x})`);
  for (let i = 0; i < 180; i++) k.update(1 / 60, 1920);
  assert.ok(Math.abs(k.x - 676) < 1, `ends 24 px left of the laser (${k.x})`);
});

test('at the screen edge it stands on the side that is visible', () => {
  const k = new Kitten(600, 300, 0);
  k.mouse.move(2, 300, 0);
  for (let i = 0; i < 300; i++) k.update(1 / 60, 1920);
  assert.ok(k.x > 20);
});
