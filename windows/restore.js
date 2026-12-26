// Runs next to the app and waits. When the app is gone, even after a crash, it
// puts the normal pointer back.
import { restore } from './pointer.js';

process.on('disconnect', () => {
  restore();
  process.exit();
});
