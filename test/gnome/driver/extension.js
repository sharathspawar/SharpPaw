// Runs inside a throwaway GNOME session (see ../run.sh), never on a real desktop.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'sharppaw@sharathspawar.github.io';
const wait = (ms) => new Promise((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { done(); return GLib.SOURCE_REMOVE; }));
const { PRESSED, RELEASED } = Clutter.ButtonState;

export default class Driver extends Extension {
  enable() {
    const file = GLib.getenv('SHARPPAW_RESULT');
    if (!file || this.ran) return;
    this.ran = true;
    const lines = [];
    this.check = (name, ok, info = '') => lines.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${info}`);
    this.run().catch((err) => this.check('no error', false, `${err}\n${err.stack}`))
      .finally(() => GLib.file_set_contents(file, `${lines.join('\n')}\nDONE\n`));
  }
  disable() {}

  async run() {
    let ext;
    for (let i = 0; i < 100; i++) {
      ext = Main.extensionManager.lookup(UUID);
      if (ext?.stateObj?._kitten && ext.stateObj._brain) break;
      await wait(200);
    }
    const app = ext?.stateObj;
    this.check('switched on', !!app?._kitten, ext?.error ?? '');
    if (!app?._kitten) return;
    Main.overview.hide();
    await wait(1500);

    const tracker = global.backend.get_cursor_tracker?.() ?? Meta.CursorTracker.get_for_display(global.display);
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
      off = Math.max(off, Math.abs(app._laser.x + 10 - x), Math.abs(app._laser.y + 10 - y));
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
    this.check('dot on the pointer', off <= 1, `${off} px off`);

    Main.extensionManager.disableExtension(UUID);
    await wait(500);
    this.check('real pointer back after switching off', tracker.get_pointer_visible());
  }
}
