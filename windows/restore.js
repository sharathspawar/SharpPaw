// Runs next to the app and waits. When the app is gone, even after a crash, it
// puts the normal pointer back. The app sends a sign of life every second: when it
// is frozen the normal pointer comes back too, and the dot when it goes on.
import { restore, showDot } from './pointer.js';

const FROZEN = 5000; // ms without a sign of life
let heard = null, frozen = false;

process.on('message', () => {
  heard = performance.now();
  if (frozen) { frozen = false; showDot(); }
});
setInterval(() => {
  if (heard === null || frozen || performance.now() - heard < FROZEN) return;
  frozen = true;
  restore();
}, 1000);

process.on('disconnect', () => {
  restore();
  process.exit();
});
