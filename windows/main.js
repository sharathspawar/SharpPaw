// SharpPaw for Windows. The laser dot is the real pointer (pointer.js). The
// kitten is drawn on see-through windows that let every click through.

import { fork } from 'node:child_process';
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, Menu, nativeImage, powerMonitor, screen, Tray } from 'electron';

import { measureShake, chooseAction } from '../src/brain.js';
import { Kitten } from '../src/kitten.js';
import { buttons, restore, showDot } from './pointer.js';

const FRAME_MS = 16;
const CALM = ['idle', 'sit', 'sleep'];
const LOG = process.env.SHARPPAW_LOG; // used by the tests
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

let windows = []; // { win, bounds }, one per screen
let left = 0, width = 0; // all screens together
let tray; // kept here, or the icon disappears

function stop(err) {
  restore();
  if (err) dialog.showErrorBox('SharpPaw stopped', String(err?.message ?? err));
  app.exit(err ? 1 : 0);
}

function openWindows() {
  for (const { win } of windows) win.destroy();
  const screens = screen.getAllDisplays();
  left = Math.min(...screens.map((s) => s.bounds.x));
  width = Math.max(...screens.map((s) => s.bounds.x + s.bounds.width)) - left;
  windows = screens.map(({ bounds }) => {
    const win = new BrowserWindow({
      ...bounds, frame: false, transparent: true, hasShadow: false, resizable: false, focusable: false,
      skipTaskbar: true, type: 'toolbar', show: false,
      webPreferences: { preload: here('preload.cjs'), backgroundThrottling: false },
    });
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadFile(here('overlay.html'));
    win.once('ready-to-show', () => win.showInactive());
    return { win, bounds };
  });
}

function run() {
  const now = () => performance.now();
  const at = screen.getCursorScreenPoint();
  const kitten = new Kitten(at.x - left, at.y, now());
  const { mouse, player } = kitten;
  let held = buttons(), last = now(), ticks = 0;

  setInterval(() => {
    const t = now(), point = screen.getCursorScreenPoint(), down = buttons();
    const x = point.x - left, y = point.y;
    if (x !== mouse.x || y !== mouse.y) mouse.move(x, y, t);
    for (const name of ['left', 'right', 'middle']) if (down[name] && !held[name]) mouse.press(name, t);
    if (held.left && !down.left) mouse.release(t);
    held = down;

    const { trail, ...input } = kitten.read(t);
    kitten.play(chooseAction({ ...input, shake: measureShake(trail) }));
    if (LOG) appendFileSync(LOG, `${JSON.stringify({ action: player.name, x, y })}\n`);

    // Save power: a quarter of the frames is enough for a resting kitten.
    if (input.idleMs > 1000 && CALM.includes(player.name) && ++ticks % 4) return;
    kitten.update(Math.min(0.1, (t - last) / 1000), width);
    last = t;
    for (const { win, bounds } of windows) {
      if (win.isDestroyed()) continue;
      win.webContents.send('frame', { x: kitten.x + left - bounds.x, y: kitten.y - bounds.y,
        heading: player.heading, pose: player.pose, t: t / 1000 });
    }
  }, FRAME_MS);
}

/** Switches "Start with Windows" on once, after installing. Then it is up to the user. */
function firstRun() {
  const seen = join(app.getPath('userData'), 'first-run-done');
  if (!app.isPackaged || existsSync(seen)) return;
  app.setLoginItemSettings({ openAtLogin: true });
  writeFileSync(seen, '');
}

function addTray() {
  tray = new Tray(nativeImage.createFromPath(here('../assets/icon.png')).resize({ width: 32, height: 32 }));
  tray.setToolTip('SharpPaw');
  const openAtLogin = app.getLoginItemSettings().openAtLogin;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Start with Windows', type: 'checkbox', checked: openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }) },
    { label: 'Switch off', click: () => stop() },
  ]));
}

if (!app.requestSingleInstanceLock()) {
  app.exit(); // already running: the first copy switches off, see below
} else {
  process.on('uncaughtException', stop);
  app.on('second-instance', () => stop()); // starting it again switches it off
  app.on('window-all-closed', () => {});   // windows are reopened when a screen is plugged in
  app.whenReady().then(() => {
    fork(here('restore.js'));
    openWindows();
    firstRun();
    addTray();
    showDot();
    run();
    // Windows loads its own pointers again at these moments.
    const again = () => setTimeout(showDot, 1000);
    powerMonitor.on('resume', again);
    powerMonitor.on('unlock-screen', again);
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
      screen.on(event, () => { openWindows(); again(); });
    }
  }).catch(stop);
}
