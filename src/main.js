import { ACTIONS } from './actions.js';
import { measureShake, chooseAction } from './brain.js';
import { drawCat, drawLaser } from './cat.js';
import { Kitten, SCALE } from './kitten.js';
import { Player } from './player.js';

const PREVIEW_S = 2.8; // how long a clicked preview overrides the brain
const stage = document.querySelector('#stage');
const overlay = document.querySelector('#overlay');
const out = Object.fromEntries([...document.querySelectorAll('[data-out]')].map((el) => [el.dataset.out, el]));
const errorBox = document.querySelector('#error');

const kitten = new Kitten(innerWidth / 2, innerHeight / 2, performance.now());
const mouse = kitten.mouse;
addEventListener('pointermove', (e) => mouse.move(e.clientX, e.clientY, performance.now()));
// mousedown, not pointerdown: pointerdown does not fire for a second button
// while the first is still held.
addEventListener('mousedown', (e) => {
  const button = ['left', 'middle', 'right'][e.button];
  if (button) mouse.press(button, performance.now());
  if (e.button === 1) e.preventDefault(); // no autoscroll
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.release(performance.now()); });
addEventListener('blur', () => mouse.release(performance.now()));
addEventListener('contextmenu', (e) => e.preventDefault());
let preview = null;

function fit(canvas, w, h) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

let ctx;
const resize = () => { ctx = fit(overlay, innerWidth, innerHeight); };
addEventListener('resize', resize);
resize();

// Preview strip: every action playing on its own, no brain involved
const THUMB = 84;
const thumbs = Object.entries(ACTIONS).map(([name, a]) => {
  const button = document.createElement('button');
  button.type = 'button';
  const canvas = document.createElement('canvas');
  const label = document.createElement('span');
  label.textContent = a.label;
  button.append(canvas, label);
  stage.append(button);
  button.addEventListener('click', () => { preview = { name, left: Math.max(PREVIEW_S, a.dur) }; kitten.play(name); });
  return { name, button, ctx: fit(canvas, THUMB, THUMB), player: new Player(name, 0.7) };
});
const still = matchMedia('(prefers-reduced-motion: reduce)');

function drawThumbs(dt, t) {
  for (const th of thumbs) {
    if (!still.matches || !th.drawn) {
      th.player.play(th.name); // restarts a finished one-shot
      th.player.update(still.matches ? 0.2 : dt, 0.7);
      th.ctx.clearRect(0, 0, THUMB, THUMB);
      drawCat(th.ctx, { x: THUMB / 2 + (ACTIONS[th.name].wide ? 19 : 0), y: THUMB - 20, scale: ACTIONS[th.name].wide ? 0.68 : 1.25, heading: th.player.heading, pose: th.player.pose, t });
      th.drawn = true;
    }
    th.button.classList.toggle('on', th.name === kitten.player.name);
  }
}

function think(input) {
  try {
    const shake = measureShake(input.trail);
    const { trail, ...rest } = input;
    const action = chooseAction({ ...rest, shake });
    kitten.play(preview ? preview.name : action);
    errorBox.hidden = true;
    return { shake, action };
  } catch (err) {
    // Keep the kitten on screen while the brain is being written.
    errorBox.textContent = `brain.js: ${err.message}`;
    errorBox.hidden = false;
    kitten.play(preview ? preview.name : 'idle');
    return { shake: '-', action: 'error' };
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const t = now / 1000;

  if (preview && (preview.left -= dt) <= 0) preview = null;
  const input = kitten.read(performance.now());
  const { shake, action } = think(input);
  kitten.update(dt, innerWidth);

  ctx.clearRect(0, 0, innerWidth, innerHeight);
  drawCat(ctx, { x: kitten.x, y: kitten.y, scale: SCALE, heading: kitten.player.heading, pose: kitten.player.pose, t });
  drawLaser(ctx, mouse.x, mouse.y);

  drawThumbs(dt, t);
  out.speed.textContent = `${Math.round(input.speed)} px/s`;
  out.distance.textContent = `${Math.round(input.distance)} px`;
  out.idle.textContent = `${(input.idleMs / 1000).toFixed(1)} s`;
  out.shake.textContent = shake;
  out.action.textContent = preview ? `${preview.name} (preview)` : action;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
