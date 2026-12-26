// Every action is a function: progress p (0 to 1) in, body pose out.
//
// Body coordinates: F = forward, S = sideways, U = up. The kitten's feet are at
// U = 0. "L" and "R" are left and right as seen on screen when it faces you.

const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };

export const STAND = Object.freeze({
  hipF: -8, hipU: 12, chestF: 6, chestU: 12.5,
  headF: 12, headS: 0, headU: 22.5, headYaw: 0, headPitch: 0,
  // paws: front-left, front-right, back-left, back-right
  flF: 7, flS: 3.8, flU: 1.6, frF: 7, frS: -3.8, frU: 1.6,
  blF: -9, blS: 4, blU: 1.6, brF: -9, brS: -4, brU: 1.6,
  tailLift: 0.9, tailCurl: 0.16, tailSway: 0,
  roll: 0, spin: 0, shiver: 0,
  eyes: 1, happy: 0, dizzy: 0,
  hearts: 0, zzz: 0, stars: 0,
  yarn: 0, yarnF: 11.5, yarnS: 0, yarnU: 14, // ball of yarn: size 0 to 1, position
  offX: 0, offY: 0, offZ: 0, // away from its spot: along the ground, and height
});

// One leg's step: on the ground while it moves back, lifted while it swings forward.
function step(pose, leg, phase, reach, height) {
  pose[leg + 'F'] += Math.cos(phase * TAU) * reach;
  pose[leg + 'U'] += Math.max(0, -Math.sin(phase * TAU)) * height;
}

function idle(p) {
  const breath = Math.sin(p * TAU);
  const blink = p > 0.93 ? 0.1 : 1;
  return { ...STAND, chestU: 12.5 + breath * 0.35, headU: 22.5 + breath * 0.5,
    tailSway: Math.sin(p * TAU) * 0.16, eyes: blink };
}

function walk(p) {
  const o = { ...STAND };
  step(o, 'fl', p, 4, 3.4); step(o, 'br', p + 0.08, 4, 3);
  step(o, 'fr', p + 0.5, 4, 3.4); step(o, 'bl', p + 0.58, 4, 3);
  const bob = Math.cos(p * TAU * 2);
  o.chestU += bob * 0.6; o.hipU -= bob * 0.6; o.headU += bob * 0.7;
  o.tailSway = Math.sin(p * TAU) * 0.14;
  o.tailLift = 1.1;
  return o;
}

function run(p) {
  const o = { ...STAND };
  step(o, 'fl', p, 7.5, 5); step(o, 'fr', p + 0.12, 7.5, 5);
  step(o, 'bl', p + 0.5, 7.5, 5); step(o, 'br', p + 0.62, 7.5, 5);
  const s = Math.sin(p * TAU), c = Math.cos(p * TAU);
  o.chestU += s * 2.2; o.hipU -= s * 2.2;
  o.chestF += c * 1.6; o.hipF -= c * 1.6;
  o.headF = 15 + c * 1.4; o.headU = 20 + s * 1.6;
  o.tailLift = 0.35 + s * 0.2; o.tailCurl = 0.05;
  return o;
}

const SIT = { ...STAND,
  hipF: -4, hipU: 7, chestF: 2.5, chestU: 14, headF: 5.5, headU: 24.5,
  flF: 6.5, flS: 2.6, frF: 6.5, frS: -2.6,
  blF: 2, blS: 6.4, brF: 2, brS: -6.4,
  tailLift: 0, tailCurl: 0, tailSway: 0.36 };

function sit(p) {
  const breath = Math.sin(p * TAU);
  return { ...SIT, headU: 24.5 + breath * 0.4, headYaw: Math.sin(p * TAU) * 0.28,
    tailSway: 0.36 + Math.sin(p * TAU * 2) * 0.05, eyes: p > 0.94 ? 0.1 : 1 };
}

function sleep(p) {
  const breath = Math.sin(p * TAU);
  return { ...STAND,
    hipF: -6, hipU: 6.4 + breath * 0.5, chestF: 3.5, chestU: 5.8 + breath * 0.4,
    headF: 10, headS: 2, headU: 8.2 + breath * 0.3, headPitch: -0.15,
    flF: 9, flS: 5, flU: 2, frF: 9, frS: -3, frU: 2,
    blF: -3, blS: 6, blU: 2, brF: -3, brS: -6, brU: 2,
    tailLift: 0, tailCurl: 0, tailSway: 0.42, eyes: 0, zzz: 1 };
}

// How far forward the laser is when the kitten stands on its spot (body units).
const LASER_F = 20.5;

// Lift one paw, bring it down on the laser, hold it there a moment, pull back.
function paw(leg) {
  return (p) => {
    const reach = ease(p / 0.3) * (1 - ease((p - 0.78) / 0.22));
    const lift = Math.sin(clamp01(p / 0.42) * Math.PI) * 13;
    const o = { ...STAND };
    o[leg + 'F'] += reach * (LASER_F - 7);
    o[leg + 'S'] *= 1 - reach;
    o[leg + 'U'] += lift;
    o.chestF += reach; o.chestU -= reach * 2;
    o.headF -= reach * 2; o.headU -= reach * 3; o.headPitch = -0.15 * reach;
    o.tailSway = Math.sin(p * TAU) * 0.2;
    return o;
  };
}

// Rear up on the back legs, then come down on the laser with both paws.
function bothPaws(p) {
  const up = Math.sin(clamp01(p / 0.5) * Math.PI);
  const reach = ease((p - 0.2) / 0.25) * (1 - ease((p - 0.8) / 0.2));
  return { ...STAND,
    hipU: 12 - up * 2, chestF: 6 - up * 6, chestU: 12.5 + up * 7 - reach * 4,
    headF: 12 - up * 7 - reach * 2.5, headU: 22.5 + up * 8 - reach * 6, headPitch: -0.2 * reach,
    flF: 7 + reach * (LASER_F - 7), flS: 3.8 - reach * 1.2, flU: 1.6 + up * 21,
    frF: 7 + reach * (LASER_F - 7), frS: -3.8 + reach * 1.2, frU: 1.6 + up * 21,
    tailLift: 0.9 + reach * 0.4 };
}

function purr(p) {
  const on = ease(p / 0.15) * (1 - ease((p - 0.85) / 0.15));
  return { ...STAND, headYaw: Math.sin(p * TAU * 1.5) * 0.35 * on, headPitch: 0.12 * on,
    tailLift: 1.35, tailCurl: 0.05, tailSway: Math.sin(p * TAU * 3) * 0.1,
    happy: on, shiver: on, hearts: on };
}

function dizzy(p) {
  const down = ease((p - 0.38) / 0.12) * (1 - ease((p - 0.84) / 0.14));
  const o = { ...STAND, spin: ease(p / 0.4) * TAU * 2, roll: down * 1.45, headPitch: -0.75 * down,
    dizzy: p > 0.2 && p < 0.92 ? 1 : 0, stars: down };
  const kick = Math.sin(p * TAU * 5) * 1.6 * down;
  o.flF += kick; o.frF -= kick; o.blF -= kick; o.brF += kick;
  return o;
}

// Upright, holding the yarn against its chest. k = 0 standing, 1 holding.
function hold(k) {
  return { ...STAND,
    hipU: 12 - k * 2.5, chestF: 6 - k * 6.5, chestU: 12.5 + k * 5.5, headF: 12 - k * 8.5, headU: 22.5 + k * 6,
    flF: 7 + k * 3, flS: 3.8 + k * 1, flU: 1.6 + k * 11.5, frF: 7 + k * 3, frS: -3.8 - k * 1, frU: 1.6 + k * 11.5 };
}

function grab(p) {
  const o = hold(1);
  step(o, 'bl', p, 3, 3); step(o, 'br', p + 0.5, 3, 3);
  o.blF += 3; o.brF += 3;
  const bob = Math.abs(Math.sin(p * TAU));
  for (const k of ['chestU', 'headU', 'flU', 'frU', 'yarnU']) o[k] += bob * 1.1;
  o.headS = Math.sin(p * TAU) * 0.9;
  o.tailSway = Math.sin(p * TAU) * 0.18;
  o.yarn = 1;
  return o;
}

function drop(p) {
  const o = hold(1 - ease(p / 0.3));
  // Falls, bounces twice while rolling away, then shrinks out of sight.
  const bounce = p < 0.25 ? 14 - 9 * (p / 0.25) ** 2 : 5 + Math.abs(Math.sin((p - 0.25) * 9)) * 6 * (1 - p);
  o.yarn = 1 - ease((p - 0.8) / 0.2);
  o.yarnF = 11.5 + p * 15;
  o.yarnU = bounce;
  o.headPitch = -0.45 * ease(p / 0.3) * (1 - ease((p - 0.8) / 0.2)); // watches it go
  return o;
}

function cuddle(p) {
  const sway = Math.sin(p * TAU);
  return { ...SIT,
    chestF: 1, chestU: 14, headF: 4.5 + Math.abs(sway) * 0.5, headU: 23.5, headS: sway * 1.8, headYaw: sway * 0.22, headPitch: -0.12,
    flF: 9.5, flS: 5.2, flU: 9.5, frF: 9.5, frS: -5.2, frU: 9.5,
    yarn: 1, yarnF: 10, yarnS: sway * 0.8, yarnU: 9.5,
    tailSway: 0.36 + sway * 0.05, happy: 1, hearts: 1 };
}

// Runs in a circle after the ball. The circle starts at the kitten's own spot
// and lies on its side of the laser, so it never runs over what you point at.
const CHASE_R = 28;
const chaseAngle = (p, side) => p * TAU + (side > 0 ? Math.PI : 0);
function chase(p, side = -1) {
  const o = run((p * 5) % 1);
  const a = chaseAngle(p, side);
  o.offX = (Math.cos(a) + side) * CHASE_R;
  o.offY = Math.sin(a) * CHASE_R;
  // Just out of reach, further along the same circle.
  o.yarn = 0.85;
  o.yarnF = 25 + Math.sin(a * 2) * 2.5;
  o.yarnS = 12;
  o.yarnU = 4.6 + Math.abs(Math.sin(a * 3)) * 4;
  return o;
}

// Front low, back high, both paws on the laser.
function catchLaser(p) {
  const k = ease(p / 0.16) * (1 - ease((p - 0.82) / 0.18));
  const pat = Math.max(0, Math.sin((p - 0.3) * TAU * 3)) * (p > 0.3 && p < 0.8 ? 2.5 : 0);
  return { ...STAND,
    hipU: 12 + k * 1.5, chestF: 6 - k * 2, chestU: 12.5 - k * 5, headF: 12 - k * 3, headU: 22.5 - k * 7, headPitch: -0.2 * k,
    flF: 7 + k * (LASER_F - 7), flS: 3.8 - k * 1.2, flU: 1.6 + pat, frF: 7 + k * (LASER_F - 7), frS: -3.8 + k * 1.2, frU: 1.6,
    tailLift: 0.9 + k * 0.4, tailSway: Math.sin(p * TAU * 3) * 0.22 * k };
}

// One playful leap: crouch, fly with legs stretched, land.
function hop(p) {
  const air = Math.max(0, Math.sin(clamp01((p - 0.12) / 0.76) * Math.PI));
  const squash = (1 - ease(p / 0.14)) + ease((p - 0.86) / 0.14);
  const o = { ...STAND, offZ: air * 15 };
  o.flF += air * 7; o.frF += air * 5; o.flU += air * 6; o.frU += air * 4;
  o.blF -= air * 6; o.brF -= air * 4; o.blU += air * 2; o.brU += air * 3;
  o.chestU += (p < 0.5 ? 1 : -1) * air * 2.5 - squash * 3;
  o.hipU -= squash * 3; o.headU -= squash * 3.5;
  o.tailLift = 0.5 + air * 0.8;
  return o;
}

// dur: seconds. loop: repeats until the brain picks something else.
// face: the kitten turns towards the viewer so you can see what it does.
// turn: the action steers by itself. wide: needs more room than one kitten.
// stay: does not follow the laser. eager: follows it this much faster.
export const ACTIONS = {
  idle:     { label: 'Idle',        dur: 3.2,  loop: true,  pose: idle, face: 0.6 },
  walk:     { label: 'Walk',        dur: 0.55, loop: true,  pose: walk },
  run:      { label: 'Run',         dur: 0.34, loop: true,  pose: run },
  catch:    { label: 'Catch laser', dur: 1.3,  loop: false, pose: catchLaser, face: 0.35 },
  hop:      { label: 'Zig-zag',     dur: 0.42, loop: false, pose: hop, eager: 1.8 },
  chase:    { label: 'Rest: chase', dur: 1.6, loop: true, pose: chase, turn: (p, side) => chaseAngle(p, side) + Math.PI / 2, wide: true },
  sit:      { label: 'Sit',         dur: 4,    loop: true,  pose: sit, face: 1.15 },
  sleep:    { label: 'Sleep',       dur: 3.4,  loop: true,  pose: sleep, face: 0.7 },
  pawLeft:  { label: 'Left click',  dur: 0.55, loop: false, pose: paw('fr'), face: 0.35 },
  pawRight: { label: 'Right click', dur: 0.55, loop: false, pose: paw('fl'), face: 0.35 },
  bothPaws: { label: 'Middle click', dur: 0.8, loop: false, pose: bothPaws, face: 0.35 },
  grab:     { label: 'Hold + move', dur: 0.5,  loop: true,  pose: grab, face: 1.15 },
  drop:     { label: 'Let go',      dur: 0.9,  loop: false, pose: drop, face: 0.9, stay: true },
  cuddle:   { label: 'Hold still',  dur: 2.4,  loop: true,  pose: cuddle, face: 1.3 },
  purr:     { label: 'Gentle shake', dur: 1.8, loop: false, pose: purr, face: 1.1 },
  dizzy:    { label: 'Hard shake',  dur: 2.8,  loop: false, pose: dizzy, face: 0.35, oneWay: true, stay: true },
};
