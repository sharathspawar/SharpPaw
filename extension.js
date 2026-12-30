// The desktop version: hides the real pointer, draws a laser dot in its exact
// place, and lets the kitten run after it.
// GNOME calls enable() and disable(). The lock screen always gets the normal pointer.
// GNOME 45 and later runs this file. linux/classic/build.js turns it into one for 3.36 to 44.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import * as builtInBrain from './src/brain.js';
import { CairoCanvas } from './src/cairo-canvas.js';
import { drawCat, drawLaser } from './src/cat.js';
import { Kitten, SCALE } from './src/kitten.js';

const WIDTH = 260, HEIGHT = 132; // room for the ball chase on either side
const FEET_X = 130, FEET_Y = 92; // where the kitten stands inside the drawing
const LASER = 20;                // size of the laser drawing, dot in the middle
// GNOME on Wayland really does report right as button 2 and middle as button 3
// here (maskmap in mutter's meta-seat-impl.c).
// GNOME 45 to 49 can also run on X11, where they have their usual order.
const WAYLAND = Meta.is_wayland_compositor?.() ?? true;
const BUTTONS = [
  ['left', Clutter.ModifierType.BUTTON1_MASK],
  [WAYLAND ? 'right' : 'middle', Clutter.ModifierType.BUTTON2_MASK],
  [WAYLAND ? 'middle' : 'right', Clutter.ModifierType.BUTTON3_MASK],
];
const LEFT = Clutter.ModifierType.BUTTON1_MASK;
const CALM = ['idle', 'sit', 'sleep'];
const SAFE_S = 10; // after this many seconds a start counts as a good one
const STARTING = GLib.build_filenamev([GLib.get_user_config_dir(), 'sharppaw', 'starting']);

// GNOME renamed these functions over the years; the ?. picks the one that exists.
function findTracker() {
  return global.backend?.get_cursor_tracker?.() ?? Meta.CursorTracker.get_for_display(global.display);
}
function keepOnTop(on) { // keeps the kitten above full-screen windows
  if (global.compositor?.disable_unredirect) global.compositor[on ? 'disable_unredirect' : 'enable_unredirect']();
  else Meta[on ? 'disable_unredirect_for_display' : 'enable_unredirect_for_display'](global.display);
}
function showPointer(tracker, on) {
  // Without the seat calls GNOME sends no clicks to windows while the pointer is hidden.
  const seat = Clutter.get_default_backend().get_default_seat();
  if (on) seat.uninhibit_unfocus(); else seat.inhibit_unfocus();
  if (tracker.inhibit_cursor_visibility) tracker[on ? 'uninhibit_cursor_visibility' : 'inhibit_cursor_visibility']();
  else tracker.set_pointer_visible(on);
}

// Calls draw for every picture the screen shows. Returns a function that stops it.
function everyFrame(actor, draw) {
  let timeline;
  try {
    timeline = new Clutter.Timeline({ actor, duration: 1000, repeat_count: -1 });
  } catch {
    // GNOME 3.36: a timeline takes no actor there, and on a slow computer it leaves no
    // time for anything else, so the desktop freezes. A timer takes turns with the rest.
    const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => { draw(); return GLib.SOURCE_CONTINUE; });
    return () => GLib.source_remove(id);
  }
  timeline.connect('new-frame', draw);
  timeline.start();
  return () => timeline.stop();
}

const clock = () => GLib.get_monotonic_time() / 1000; // ms

// GNOME 45 and 46 can start an extension twice when two are switched on at the same
// time, and would then switch off only one of them.
let running = null;

export default class KittenCursor extends Extension {
  enable() {
    running?.disable();
    running = this;

    // The last start never got past its first seconds: the desktop froze or crashed.
    // GNOME would start the kitten again at every login, so switch it off for good.
    if (GLib.file_test(STARTING, GLib.FileTest.EXISTS)) {
      GLib.unlink(STARTING);
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        Main.extensionManager.disableExtension(this.uuid);
        Main.notify('SharpPaw is switched off', 'The desktop stopped right after the kitten started last time. To try again, open SharpPaw from the app menu.');
        return GLib.SOURCE_REMOVE;
      });
      return;
    }
    GLib.mkdir_with_parents(GLib.path_get_dirname(STARTING), 0o700);
    GLib.file_set_contents(STARTING, '');
    this._safeId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, SAFE_S, () => {
      this._safeId = 0;
      GLib.unlink(STARTING);
      return GLib.SOURCE_REMOVE;
    });

    const [x, y, mods] = global.get_pointer();
    this._kitten = new Kitten(x, y, clock());
    this._mods = mods;
    this._last = clock();
    this._ticks = 0;
    this._brain = builtInBrain;
    this._lastError = null;

    this._area = new St.DrawingArea({ width: WIDTH, height: HEIGHT, reactive: false });
    this._area.connect('repaint', () => this._draw());
    this._area.connect('destroy', () => this._stop('the kitten is gone'));
    global.stage.add_child(this._area);
    this._laser = new St.DrawingArea({ width: LASER, height: LASER, reactive: false });
    this._laser.connect('repaint', () => this._paint(this._laser, (ctx) => drawLaser(ctx, LASER / 2, LASER / 2)));
    this._laser.connect('destroy', () => this._stop('the dot is gone'));
    global.stage.add_child(this._laser);

    // A project folder linked into GNOME (see the README) reads brain.js again on every
    // save. An installed copy never picks up a changed file.
    if (GLib.file_test(this.path, GLib.FileTest.IS_SYMLINK)) {
      this._loadBrain();
      this._watchBrain();
    }

    this._stopFrames = everyFrame(this._area, () => this._frame());
    this._place();

    keepOnTop(true);
    this._tracker = findTracker();
    showPointer(this._tracker, false);
  }

  disable() {
    if (running === this) running = null;
    // Give the pointer back first, whatever happens after.
    if (this._tracker) {
      showPointer(this._tracker, true);
      keepOnTop(false);
    }
    this._tracker = null;
    if (this._safeId) {
      GLib.source_remove(this._safeId);
      GLib.unlink(STARTING);
    }
    this._safeId = 0;
    this._stopFrames?.();
    this._stopFrames = null;
    if (this._reloadId) GLib.source_remove(this._reloadId);
    this._reloadId = 0;
    this._monitor?.cancel();
    this._monitor = null;
    const drawn = [this._area, this._laser];
    this._area = this._laser = this._kitten = this._brain = null; // before destroy, which calls _stop
    for (const area of drawn) area?.destroy();
  }

  /** Something is broken. Never leave the desktop without a pointer. */
  _stop(err) {
    if (!this._area) return; // already off
    console.error(err, 'SharpPaw stopped');
    this.disable();
  }

  _paint(area, draw) {
    try {
      const cr = area.get_context();
      try { draw(new CairoCanvas(cr)); } finally { cr.$dispose(); }
    } catch (err) { // not at once: GNOME is still busy with this drawing
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        if (area === this._area || area === this._laser) this._stop(err);
        return GLib.SOURCE_REMOVE;
      });
    }
  }

  // The ?v= makes GNOME read the file again; it otherwise keeps the first copy
  // until you log out.
  async _loadBrain() {
    try {
      const brain = await import(`${this.dir.get_uri()}/src/brain.js?v=${GLib.get_real_time()}`);
      if (!this._area) return; // switched off while loading
      this._brain = brain;
      this._lastError = null;
    } catch (err) {
      this._report(err);
    }
  }

  // Saving brain.js updates the kitten straight away.
  _watchBrain() {
    this._monitor = this.dir.get_child('src').monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null);
    this._monitor.connect('changed', (_m, file, other) => {
      if (![file, other].some((f) => f?.get_basename() === 'brain.js')) return;
      if (this._reloadId) GLib.source_remove(this._reloadId);
      this._reloadId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => {
        this._reloadId = 0;
        this._loadBrain();
        return GLib.SOURCE_REMOVE;
      });
    });
  }

  _report(err) {
    const text = `${err?.message ?? err}`;
    if (!this._area || text === this._lastError) return; // once per problem, not 60 times a second
    this._lastError = text;
    console.error(`SharpPaw, brain.js: ${text}`);
    Main.notify('SharpPaw: problem in brain.js', text);
  }

  _think(input) {
    try {
      const { trail, ...rest } = input;
      const shake = this._brain.measureShake(trail);
      return this._brain.chooseAction({ ...rest, shake });
    } catch (err) {
      this._report(err);
      return 'idle';
    }
  }

  _frame() {
    try {
      const now = clock();
      const [x, y, mods] = global.get_pointer();
      const { mouse, player } = this._kitten;
      if (x !== mouse.x || y !== mouse.y) mouse.move(x, y, now);
      for (const [name, mask] of BUTTONS) {
        if (mods & mask && !(this._mods & mask)) mouse.press(name, now);
      }
      if (this._mods & LEFT && !(mods & LEFT)) mouse.release(now);
      this._mods = mods;

      // Before GNOME 49 other code can switch the pointer back on.
      if (!this._tracker.inhibit_cursor_visibility && this._tracker.get_pointer_visible()) this._tracker.set_pointer_visible(false);

      this._laser.set_position(Math.round(x) - LASER / 2, Math.round(y) - LASER / 2);

      const input = this._kitten.read(now);
      try {
        this._kitten.play(this._think(input));
      } catch (err) { // the brain returned a name that does not exist
        this._report(err);
        this._kitten.play('idle');
      }

      // Save power: a quarter of the frames is enough for a resting kitten.
      if (input.idleMs > 1000 && CALM.includes(player.name) && ++this._ticks % 4) return;
      this._kitten.update(Math.min(0.1, (now - this._last) / 1000), global.stage.width);
      this._last = now;
      this._place();
      this._area.queue_repaint();
    } catch (err) {
      this._stop(err);
    }
  }

  _place() {
    this._area.set_position(Math.round(this._kitten.x) - FEET_X, Math.round(this._kitten.y) - FEET_Y);
    if (global.stage.get_last_child() !== this._laser) { // something opened above us
      global.stage.set_child_above_sibling(this._area, null);
      global.stage.set_child_above_sibling(this._laser, null);
    }
  }

  _draw() {
    const { heading, pose } = this._kitten.player;
    this._paint(this._area, (ctx) => drawCat(ctx, { x: FEET_X, y: FEET_Y, scale: SCALE, heading, pose, t: clock() / 1000 }));
  }
}
