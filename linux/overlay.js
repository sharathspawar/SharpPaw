// SharpPaw for X11 desktops without GNOME Shell: XFCE, Cinnamon, MATE, KDE on X11.
// Two small see-through windows, one for the kitten and one for the laser dot.
// Usage: gjs -m overlay.js [on|off|toggle]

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
const LOG = GLib.getenv('SHARPPAW_LOG'); // used by the tests
const HERE = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const AUTOSTART = `${GLib.get_user_config_dir()}/autostart/sharppaw.desktop`;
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
    draw(new CairoCanvas(cr));
    cr.$dispose();
    return true;
  });
  win.realize();
  win.get_window().input_shape_combine_region(new Cairo.Region(), 0, 0); // no clickable area
  win.show_all();
  return win;
}

/** Like the GNOME extension: once switched on, it comes back at the next login. */
function startAtLogin(on) {
  if (!on) { GLib.unlink(AUTOSTART); return; }
  GLib.mkdir_with_parents(GLib.path_get_dirname(AUTOSTART), 0o755);
  GLib.file_set_contents(AUTOSTART, '[Desktop Entry]\nType=Application\nName=SharpPaw\nExec=sharppaw on\nIcon=sharppaw\n');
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

  // The dot is showing, so the real pointer can go. It returns when we exit.
  app.hider = Gio.Subprocess.new(['python3', `${HERE}/hide-pointer.py`], Gio.SubprocessFlags.STDIN_PIPE);

  let last = clock(), ticks = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, FRAME_MS, () => {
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
    if (LOG) print(JSON.stringify({ action: player.name, x, y, distance: Math.round(kitten.distance) }));

    // Menus and new windows open above us, so climb back on top now and then.
    if (ticks % 6 === 0) {
      dot.get_window().raise();
      body.get_window().restack(dot.get_window(), false);
    }
    // Save power: a quarter of the frames is enough for a resting kitten.
    if (input.idleMs > 1000 && CALM.includes(player.name) && ticks % 4) return GLib.SOURCE_CONTINUE;
    kitten.update(Math.min(0.1, (now - last) / 1000), root.get_width());
    last = now;
    place();
    body.queue_draw();
    return GLib.SOURCE_CONTINUE;
  });
}

const want = ARGV[0] ?? 'toggle';
const app = new Gtk.Application({ application_id: 'io.github.sharathspawar.SharpPaw' });
const quit = new Gio.SimpleAction({ name: 'quit' });
quit.connect('activate', () => { startAtLogin(false); app.quit(); });
app.add_action(quit);

let failed = false, started = false;
function begin() {
  try {
    start(app);
    startAtLogin(true);
  } catch (err) {
    fail(err.message);
  }
}
function fail(text) {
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
  if (want !== 'on') app.activate_action('quit', null);
  Gio.bus_get_sync(Gio.BusType.SESSION, null).flush_sync(null);
} else if (want !== 'off') {
  app.run([]);
}
System.exit(failed ? 1 : 0);
