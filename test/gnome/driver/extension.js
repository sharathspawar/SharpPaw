// Runs inside a throwaway GNOME session (see ../run.sh), never on a real desktop.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUIDS = ['sharppaw@sharathspawar.github.io', 'sharppaw-classic@sharathspawar.github.io']; // GNOME 45 on, and before
const wait = (ms) => new Promise((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { done(); return GLib.SOURCE_REMOVE; }));
const { PRESSED, RELEASED } = Clutter.ButtonState;

let ran = false; // not in the class: GNOME 45 and 46 can make two of them

export default class Driver extends Extension {
  enable() {
    const file = GLib.getenv('SHARPPAW_RESULT');
    if (!file || ran) return;
    ran = true;
    const lines = [];
    this.check = (name, ok, info = '') => lines.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`);
    this.run().catch((err) => this.check('no error', false, `${err}\n${err.stack}`))
      .finally(() => GLib.file_set_contents(file, `${lines.join('\n')}\nDONE\n`));
  }
  disable() {}

  async run() {
    let ext;
    for (let i = 0; i < 100; i++) {
      ext = UUIDS.map((id) => Main.extensionManager.lookup(id)).find((e) => e?.stateObj);
      if (ext?.stateObj?._kitten && ext.stateObj._brain) break;
      await wait(200);
    }
    const app = ext?.stateObj;
    this.check('switched on', !!app?._kitten, ext?.error ?? '');
    if (!app?._kitten) return;
    Main.overview.hide();
    await wait(1500);

    const tracker = global.backend?.get_cursor_tracker?.() ?? Meta.CursorTracker.get_for_display(global.display);
    const mouse = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const t = () => GLib.get_monotonic_time();
    let x = 400, y = 400, seen = new Set(), off = 0;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 8, () => {
      if (!app._kitten) return GLib.SOURCE_REMOVE;
      seen.add(app._kitten.player.name);
      return GLib.SOURCE_CONTINUE;
    });
    const to = (nx, ny) => { x = nx; y = ny; mouse.notify_absolute_motion(t(), x, y); };
    const glide = async (nx, ny, ms) => {
      const sx = x, sy = y, n = Math.max(1, Math.round(ms / 10));
      for (let i = 1; i <= n; i++) {
        to(sx + ((nx - sx) * i) / n, sy + ((ny - sy) * i) / n);
        await wait(10);
      }
      await wait(60);
      if (app._laser) off = Math.max(off, Math.abs(app._laser.x + 10 - x), Math.abs(app._laser.y + 10 - y));
    };
    const expect = (name, ...actions) => {
      this.check(name, actions.every((a) => seen.has(a)), `saw ${[...seen].join(',')}`);
      seen = new Set();
    };
    const click = async (button) => {
      mouse.notify_button(t(), button, PRESSED); await wait(90);
      mouse.notify_button(t(), button, RELEASED); await wait(900);
    };

    to(400, 400); await wait(1500);
    this.check('real pointer hidden', !tracker.get_pointer_visible());
    seen = new Set();
    await glide(560, 400, 1600); expect('slow move: walk', 'walk');
    await wait(1200); expect('stop: catch', 'catch');
    await glide(1150, 420, 300); await wait(150); expect('fast move: run', 'run');
    await wait(2500); seen = new Set();
    await click(Clutter.BUTTON_PRIMARY); expect('left click', 'pawLeft');
    await click(Clutter.BUTTON_SECONDARY); expect('right click', 'pawRight');
    await click(Clutter.BUTTON_MIDDLE); expect('middle click', 'bothPaws');
    mouse.notify_button(t(), Clutter.BUTTON_PRIMARY, PRESSED);
    await glide(900, 500, 700); expect('hold and move: grab', 'grab');
    mouse.notify_button(t(), Clutter.BUTTON_PRIMARY, RELEASED);
    await wait(300); expect('let go: drop', 'drop');
    await wait(2500);
    mouse.notify_button(t(), Clutter.BUTTON_PRIMARY, PRESSED);
    await wait(1600); expect('hold still: cuddle', 'cuddle');
    mouse.notify_button(t(), Clutter.BUTTON_PRIMARY, RELEASED);
    await wait(1500);
    for (let i = 0; i < 5; i++) await glide(700 + (i % 2) * 110, 480 - i * 12, 130);
    expect('zig-zag: hop', 'hop');
    await wait(4500); expect('rest: chase the ball', 'chase');

    // Does a real window still get the mouse?
    await click(Clutter.BUTTON_PRIMARY); // older GNOME opened its desktop menu during "hold still"; close it
    const file = `${GLib.getenv('SHARPPAW_RESULT')}.window`;
    const win = Gio.Subprocess.new([...GLib.getenv('SHARPPAW_WINDOW').split(' '), file], Gio.SubprocessFlags.NONE);
    const started = t();
    for (let i = 0; i < 100 && global.display.focus_window?.title !== 'SharpPaw test'; i++) await wait(100);
    this.check('test window opened', global.display.focus_window?.title === 'SharpPaw test', `after ${Math.round((t() - started) / 1000)} ms`);
    await wait(1500);
    const reached = async (name) => {
      const read = () => JSON.parse(new TextDecoder().decode(GLib.file_get_contents(file)[1]));
      const before = read();
      await glide(500, 400, 300);
      for (const b of [Clutter.BUTTON_PRIMARY, Clutter.BUTTON_MIDDLE, Clutter.BUTTON_SECONDARY]) {
        mouse.notify_button(t(), b, PRESSED); await wait(80);
        mouse.notify_button(t(), b, RELEASED); await wait(250);
      }
      mouse.notify_discrete_scroll(t(), Clutter.ScrollDirection.DOWN, Clutter.ScrollSource.WHEEL); await wait(300);
      const now = read(), got = Object.keys(now).map((k) => now[k] - before[k]);
      this.check(name, got[0] === 3 && got[1] > 0 && got[2] > 0, `clicks, moves, scrolls: ${got}`);
      await glide(420, 400, 200);
    };
    await reached('kitten on: a window gets clicks, movement and scrolling');
    this.check('dot on the pointer', off <= 1, `${off} px off`);

    // Only a linked project folder may pick up a changed brain.js.
    const linked = GLib.file_test(ext.path, GLib.FileTest.IS_SYMLINK), before = app._brain;
    const brainFile = ext.dir.get_child('src').get_child('brain.js');
    if (ext.uuid === UUIDS[1]) {
      this.check('installed: everything is in one file, so there is no brain.js to change', !brainFile.query_exists(null));
    } else {
      brainFile.set_attribute_uint64('time::modified', Math.floor(GLib.get_real_time() / 1e6), Gio.FileQueryInfoFlags.NONE, null);
      await wait(1500);
      this.check(linked ? 'project folder: a saved brain.js is loaded' : 'installed: a changed brain.js is ignored',
        (app._brain !== before) === linked);
    }

    Main.extensionManager.disableExtension(ext.uuid);
    await wait(500);
    this.check('real pointer back after switching off', tracker.get_pointer_visible());
    await reached('kitten off: a window gets them too');
    win.force_exit();
  }
}
