// SharpPaw for Windows. The laser dot is the real pointer (pointer.js). The
// kitten is drawn on see-through windows that let every click through.

import { fork } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, Menu, nativeImage, powerMonitor, screen, Tray } from 'electron';

import { measureShake, chooseAction } from '../src/brain.js';
import { Kitten } from '../src/kitten.js';
import { buttons, restore, showDot } from './pointer.js';

const FRAME_MS = 16;
const CALM = ['idle', 'sit', 'sleep'];
const LOG = process.env.SHARPPAW_LOG; // used by the tests: only what the kitten does, never where the mouse is
const AT_LOGIN = '--login'; // Windows starts us with this
const STATE = join(app.getPath('userData'), 'state'); // what the user chose last: on or off
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

let windows = []; // { win, bounds }, one per screen
let left = 0, width = 0; // all screens together
// When a part of the app crashed. After a restart we are told about the ones before it.
const PROBLEMS = '--problems=';
const problems = (process.argv.find((a) => a.startsWith(PROBLEMS)) ?? PROBLEMS).slice(PROBLEMS.length).split(',').filter(Boolean).map(Number);
let helper; // the program that puts the normal pointer back
let graphics = null, graphicsLost = 0; // the number of the graphics part, and when we last lost it
let tray; // kept here, or the icon disappears

function stop(err) {
  restore();
  if (err) dialog.showErrorBox('SharpPaw stopped', String(err?.message ?? err));
  app.exit(err ? 1 : 0);
}

/** A part of the app crashed: start it again. At the fourth time within a minute, give up. */
function retry(part, err) {
  if (LOG) appendFileSync(`${LOG}.problems`, `${Date.now()} ${err}\n`);
  const now = Date.now();
  while (problems.length && now - problems[0] > 60000) problems.shift();
  if (problems.push(now) > 3) stop(err); else setTimeout(part, 500);
}

/** The helper puts the normal pointer back when this app is gone. */
function startHelper() {
  // detached: otherwise Windows ends it together with a crashed app.
  helper = fork(here('restore.js'), [], { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  helper.on('error', () => {}); // 'exit' follows
  helper.on('exit', () => retry(startHelper, 'The helper for the normal pointer does not run.'));
}

const alive = (pid) => {
  try { return process.kill(pid, 0); } catch (err) { return err.code === 'EPERM'; }
};

function noGraphics() {
  if (Date.now() - graphicsLost < 1000) return; // Electron told us, and we saw it ourselves
  graphicsLost = Date.now();
  graphics = null;
  // New windows stay empty without it, so start the whole app again.
  retry(() => {
    const args = process.argv.slice(1).filter((a) => !a.startsWith(PROBLEMS));
    app.relaunch({ args: [...args, PROBLEMS + problems.join()] });
    stop();
  }, 'The graphics part keeps crashing.');
}

/** Every second. Electron does not always tell us that the graphics part is gone, so look. */
function check() {
  if (helper.connected) helper.send('alive', () => {}); // a failure means it is gone, and 'exit' follows
  const pid = app.getAppMetrics().find(({ type }) => type === 'GPU')?.pid;
  if (LOG && pid !== graphics) appendFileSync(`${LOG}.problems`, `${Date.now()} graphics part: ${pid}, was ${graphics}\n`);
  if (graphics && !alive(graphics)) noGraphics();
  else if (pid && alive(pid)) graphics = pid;
}

function openWindows() {
  const old = windows;
  windows = [];
  for (const { win } of old) win.destroy();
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
    win.webContents.on('render-process-gone', () => {
      if (windows.some((w) => w.win === win)) retry(openWindows, 'The kitten could not be drawn.');
    });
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
    if (LOG) appendFileSync(LOG, `${JSON.stringify({ action: player.name })}\n`);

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

const startsWithWindows = () => app.getLoginItemSettings({ args: [AT_LOGIN] }).openAtLogin;
const startWithWindows = (on) => app.setLoginItemSettings({ openAtLogin: on, args: [AT_LOGIN] });

/** The user switches the kitten off. It stays off at the next login. */
function switchOff() {
  writeFileSync(STATE, 'off');
  stop();
}

function addTray() {
  tray = new Tray(nativeImage.createFromPath(here('../assets/icon.png')).resize({ width: 32, height: 32 }));
  tray.setToolTip('SharpPaw');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Start with Windows', type: 'checkbox', checked: startsWithWindows(),
      click: (item) => startWithWindows(item.checked) },
    { label: 'Switch off', click: switchOff },
  ]));
}

const atLogin = process.argv.includes(AT_LOGIN);
if (atLogin && existsSync(STATE) && readFileSync(STATE, 'utf8') === 'off') {
  app.exit(); // the user switched it off, so leave it off
} else if (!app.requestSingleInstanceLock({ atLogin })) {
  app.exit(); // already running: the first copy switches off, see below
} else {
  process.on('uncaughtException', stop);
  app.on('second-instance', (_event, _args, _folder, other) => {
    // Starting it by hand again switches it off. Not at once: if we are gone before
    // the second copy has its answer, it thinks it is alone and stays.
    if (!other.atLogin) setTimeout(switchOff, 500);
  });
  app.on('child-process-gone', (_event, { type, reason, exitCode }) => {
    if (LOG) appendFileSync(`${LOG}.problems`, `${Date.now()} gone: ${type} ${reason} ${exitCode}\n`);
    if (type === 'GPU') noGraphics();
  });
  app.on('window-all-closed', () => {});   // windows are reopened when a screen is plugged in
  app.whenReady().then(() => {
    startHelper();
    openWindows();
    if (app.isPackaged && !existsSync(STATE)) startWithWindows(true); // just installed
    writeFileSync(STATE, 'on');
    addTray();
    // The helper of the app before us may still be putting the normal pointer back.
    if (problems.length) setTimeout(showDot, 1500);
    showDot();
    run();
    setInterval(check, 1000);
    // Windows loads its own pointers again at these moments.
    const again = () => setTimeout(showDot, 1000);
    powerMonitor.on('resume', again);
    powerMonitor.on('unlock-screen', again);
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) {
      screen.on(event, () => { openWindows(); again(); });
    }
  }).catch(stop);
}
