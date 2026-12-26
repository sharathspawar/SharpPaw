// Draws the kitten where main.js says. One of these runs on every screen.
import { drawCat } from '../src/cat.js';
import { SCALE } from '../src/kitten.js';

const REACH = 135; // px around the kitten that a drawing can touch
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
let next = null, old = null;

function fit() {
  canvas.width = Math.round(innerWidth * devicePixelRatio);
  canvas.height = Math.round(innerHeight * devicePixelRatio);
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  old = null;
}
addEventListener('resize', fit);
fit();

function draw() {
  if (old) ctx.clearRect(old.x - REACH, old.y - REACH, REACH * 2, REACH * 2);
  drawCat(ctx, { ...next, scale: SCALE });
  old = next;
  next = null;
}

window.onFrame((frame) => {
  if (!next) requestAnimationFrame(draw);
  next = frame;
});
