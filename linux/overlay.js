// SharpPaw for X11 desktops without GNOME Shell: XFCE, Cinnamon, MATE, KDE on X11.
// Two small see-through windows, one for the kitten and one for the laser dot.
// Started and stopped by the sharppaw command: gjs -m overlay.js on|off

import Cairo from 'cairo';
import Gdk from 'gi://Gdk?version=3.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=3.0';
import System from 'system';

import { measureShake, chooseAction } from '../src/brain.js';
import { CairoCanvas } from '../src/cairo-canvas.js';
import { drawCat, drawLaser } from '../src/cat.js';
import { Kitten, SCALE } from '../src/kitten.js';

const WIDTH = 260, HEIGHT = 132; // same room as in extension.js
const FEET_X = 130, FEET_Y = 92;
const LASER = 20;
const FRAME_MS = 16;
const CALM = ['idle', 'sit', 'sleep'];
const BUTTONS = [
  ['left', Gdk.ModifierType.BUTTON1_MASK],
  ['middle', Gdk.ModifierType.BUTTON2_MASK],
  ['right', Gdk.ModifierType.BUTTON3_MASK],
];
const LOG = GLib.getenv('SHARPPAW_LOG'); // used by the tests: only what the kitten does, never where the mouse is
const HERE = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const HELPER = `${HERE}/hide-pointer.py`;
const clock = () => GLib.get_monotonic_time() / 1000; // ms

/** A window that floats above everything and lets every click through. */
function floating(width, height, draw) {
  const win = new Gtk.Window({ type: Gtk.WindowType.POPUP, app_paintable: true, accept_focus: false });
  win.set_visual(win.get_screen().get_rgba_visual());
  win.set_default_size(width, height);
  win.connect('draw', (_w, cr) => {
    cr.setOperator(Cairo.Operator.CLEAR);
    cr.paint();
    cr.setOperator(Cairo.Operator.OVER);
    try {
      draw(new CairoCanvas(cr));
    } catch (err) { // not at once: GTK is still busy with this drawing
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { fail(err.message); return GLib.SOURCE_REMOVE; });
    }
    cr.$dispose();
    return true;
  });
  win.realize();
  win.get_window().input_shape_combine_region(new Cairo.Region(), 0, 0); // no clickable area
  win.show_all();
  return win;
}

const seeThrough = () => {
  const screen = Gdk.Screen.get_default();
  return screen.get_rgba_visual() !== null && screen.is_composited();
};

function start(app) {
  const screen = Gdk.Screen.get_default();
  const root = screen.get_root_window();
  const device = Gdk.Display.get_default().get_default_seat().get_pointer();
  const readMouse = () => root.get_device_position(device).slice(-3); // x, y, buttons

  let [x, y, held] = readMouse();
  const kitten = new Kitten(x, y, clock());
  const { mouse, player } = kitten;

  const body = floating(WIDTH, HEIGHT, (ctx) => drawCat(ctx, {
    x: FEET_X, y: FEET_Y, scale: SCALE, heading: player.heading, pose: player.pose, t: clock() / 1000 }));
  const dot = floating(LASER, LASER, (ctx) => drawLaser(ctx, LASER / 2, LASER / 2));

  const place = () => {
    dot.move(Math.round(x) - LASER / 2, Math.round(y) - LASER / 2);
    body.move(Math.round(kitten.x) - FEET_X, Math.round(kitten.y) - FEET_Y);
  };
  place();

  // The helper hides the real pointer. It brings it back when we exit, and also when
  // we are frozen: then it no longer hears from us.
  let hider = null;
  const hidePointer = () => {
    const mine = Gio.Subprocess.new(['python3', HELPER], Gio.SubprocessFlags.STDIN_PIPE);
    mine.wait_async(null, () => {
      if (hider === mine) fail('The kitten stopped because it could not go on safely. Start SharpPaw again to bring it back.');
    });
    hider = mine;
  };
  const showPointer = () => {
    const old = hider;
    hider = null;
    old?.force_exit();
  };

  /** Is the red of the dot really on the screen, where we put it? */
  const dotSeen = () => {
    try {
      const at = (v, size) => Math.max(0, Math.min(size - 4, Math.round(v) - 2));
      const spot = Gdk.pixbuf_get_from_window(root, at(x, root.get_width()), at(y, root.get_height()), 4, 4);
      const colours = spot.get_pixels(), step = spot.get_n_channels();
      for (let i = 0; i + 2 < 4 * step; i += step) if (colours[i] > 200 && colours[i + 1] < 80 && colours[i + 2] < 80) return true;
    } catch (err) { /* it cannot look at the screen */ }
    return false;
  };

  // The real pointer goes only when the dot is seen. Window effects that have just started,
  // at login for example, may not draw our windows yet: then show them once more.
  let playing = false, coming = false;
  const hide = () => { try { hidePointer(); } catch (err) { fail(err.message); } };
  const come = () => {
    if (coming || playing) return;
    coming = true;
    let waits = 0;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
      if (!screen.is_composited()) { coming = false; return GLib.SOURCE_REMOVE; }
      waits++;
      const seen = waits > 1 && dotSeen();
      if (seen || waits > 100) { // not seen in 10 seconds: play on, and keep the real pointer too
        if (LOG) print(`the dot is ${seen ? 'there' : 'NOT seen'} after ${waits}`);
        coming = false;
        playing = true;
        if (seen) hide();
        return GLib.SOURCE_REMOVE;
      }
      if (waits % 10 === 0) { body.hide(); dot.hide(); if (LOG) print(`show it again after ${waits}`); }
      [x, y] = readMouse();
      place();
      body.show();
      dot.show();
      return GLib.SOURCE_CONTINUE;
    });
  };
  come();
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
    if (!GLib.file_test(HELPER, GLib.FileTest.EXISTS)) app.quit(); // SharpPaw was removed
    else if (playing && !hider && !failed && dotSeen()) hide(); // the dot shows up after all
    else hider?.get_stdin_pipe().write_bytes(GLib.Bytes.new(new Uint8Array([46])), null);
    return GLib.SOURCE_CONTINUE;
  });

  // Without window effects our see-through windows would be black boxes, so rest until
  // they are back. KDE switches them off during some full-screen games.
  screen.connect('composited-changed', () => {
    if (LOG) print(`window effects: ${screen.is_composited()}`);
    if (screen.is_composited()) { come(); return; }
    playing = false;
    body.hide();
    dot.hide();
    showPointer();
  });

  let last = clock(), ticks = 0;
  const frame = () => {
    if (!playing) return; // resting, see above
    const now = clock();
    let buttons;
    [x, y, buttons] = readMouse();
    if (x !== mouse.x || y !== mouse.y) mouse.move(x, y, now);
    for (const [name, mask] of BUTTONS) if (buttons & mask && !(held & mask)) mouse.press(name, now);
    if (held & BUTTONS[0][1] && !(buttons & BUTTONS[0][1])) mouse.release(now);
    held = buttons;

    const { trail, ...input } = kitten.read(now);
    kitten.play(chooseAction({ ...input, shake: measureShake(trail) }));
    ticks++;
    if (LOG) print(JSON.stringify({ action: player.name }));

    // Menus and new windows open above us, so climb back on top now and then.
    if (ticks % 6 === 0) {
      dot.get_window().raise();
      body.get_window().restack(dot.get_window(), false);
    }
    // Save power: a quarter of the frames is enough for a resting kitten.
    if (input.idleMs > 1000 && CALM.includes(player.name) && ticks % 4) return;
    kitten.update(Math.min(0.1, (now - last) / 1000), root.get_width());
    last = now;
    place();
    body.queue_draw();
  };
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, FRAME_MS, () => {
    try {
      frame();
      return GLib.SOURCE_CONTINUE;
    } catch (err) { // never leave the desktop without a pointer: it returns when we quit
      fail(err.message);
      return GLib.SOURCE_REMOVE;
    }
  });
}

const want = ARGV[0] ?? 'on';
const app = new Gtk.Application({ application_id: 'io.github.sharathspawar.SharpPaw' });
const quit = new Gio.SimpleAction({ name: 'quit' });
quit.connect('activate', () => app.quit());
app.add_action(quit);

let failed = false, started = false;
function begin() {
  try {
    start(app);
  } catch (err) {
    fail(err.message);
  }
}
function fail(text) {
  if (failed) return;
  printerr(`SharpPaw: ${text}`);
  const note = new Gio.Notification();
  note.set_title('SharpPaw');
  note.set_body(text);
  app.send_notification(null, note);
  failed = true;
  app.quit();
}
app.connect('activate', () => {
  if (started) return;
  started = true;
  app.hold();
  // At login the desktop may still be starting its window effects.
  let tries = 40;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
    if (seeThrough()) begin();
    else if (--tries) return GLib.SOURCE_CONTINUE;
    else fail('Your desktop has window effects (compositing) switched off. Switch them on and try again.');
    return GLib.SOURCE_REMOVE;
  });
});

app.register(null);
if (app.is_remote) { // SharpPaw is already running
  if (want === 'off') app.activate_action('quit', null);
  Gio.bus_get_sync(Gio.BusType.SESSION, null).flush_sync(null);
} else if (want !== 'off') {
  app.run([]);
}
System.exit(failed ? 1 : 0);
