// Breaks SharpPaw on purpose in a throwaway GNOME session (TEST=crash ../run.sh).
// Whatever goes wrong, the desktop must go on and the normal pointer must come back.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUIDS = ['sharppaw@sharathspawar.github.io', 'sharppaw-classic@sharathspawar.github.io'];
const wait = (ms) => new Promise((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => { done(); return GLib.SOURCE_REMOVE; }));

let ran = false; // not in the class: GNOME 45 and 46 can make two of them

export default class Crash extends Extension {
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
      if (ext?.stateObj?._kitten) break;
      await wait(200);
    }
    const app = ext?.stateObj;
    this.check('switched on', !!app?._kitten, ext?.error ?? '');
    if (!app?._kitten) return;
    Main.overview.hide();
    await wait(1500);

    const tracker = global.backend?.get_cursor_tracker?.() ?? Meta.CursorTracker.get_for_display(global.display);
    const mouse = Clutter.get_default_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = async (n = 15) => {
      for (let i = 0; i < n; i++) { mouse.notify_absolute_motion(GLib.get_monotonic_time(), 300 + ((i * 37) % 500), 300 + ((i * 23) % 200)); await wait(20); }
    };
    const things = global.stage.get_n_children() - 2; // without the kitten and the dot
    const isOn = () => !!app._kitten && !tracker.get_pointer_visible() && global.stage.get_n_children() === things + 2;
    const isOff = () => !app._kitten && tracker.get_pointer_visible() && global.stage.get_n_children() === things;
    const state = () => `kitten: ${!!app._kitten}, normal pointer: ${tracker.get_pointer_visible()}, left on screen: ${global.stage.get_n_children() - things}`;
    const setOn = async (on) => { Main.extensionManager[on ? 'enableExtension' : 'disableExtension'](ext.uuid); await wait(400); };
    const again = async () => { await setOn(false); await setOn(true); await move(5); };
    await move();
    this.check('at the start the kitten is on', isOn(), state());

    const broken = (what) => () => { throw new Error(`${what}, made by the test`); };
    const breaks = {
      'an error while moving': () => { app._kitten.read = broken('moving'); },
      'an error while drawing the kitten': () => { app._area.get_context = broken('kitten'); },
      'an error while drawing the dot': () => { app._laser.get_context = broken('dot'); app._laser.queue_repaint(); },
      'the kitten is lost': () => { app._area.destroy(); },
      'the dot is lost': () => { app._laser.destroy(); },
    };
    for (const [name, damage] of Object.entries(breaks)) {
      damage(); await move(); await wait(500);
      this.check(`${name}: the normal pointer is back`, isOff(), state());
      await again();
      this.check(`${name}: it can be switched on again`, isOn(), state());
    }

    Main.sessionMode.pushMode('unlock-dialog'); await wait(700);
    this.check('locked: the normal pointer is back', isOff(), state());
    Main.sessionMode.popMode('unlock-dialog'); await wait(700); await move(5);
    this.check('unlocked: the kitten is back', isOn(), state());

    // GNOME 45 and 46 can start an extension twice when two are switched on at the same time.
    app.enable(); await move(5); await wait(300);
    this.check('started twice: one kitten', isOn(), state());
    await setOn(false);
    this.check('started twice, then switched off: the normal pointer is back', isOff(), state());
    const { uuid, dir, path, metadata } = ext;
    await setOn(true);
    const copy = new app.constructor({ ...metadata, uuid, dir, path, metadata });
    copy.enable(); await move(5); await wait(300);
    this.check('a second copy started: one kitten', !app._kitten && !!copy._kitten && global.stage.get_n_children() === things + 2, state());
    copy.disable(); await wait(300);
    this.check('the second copy switched off: the normal pointer is back', isOff(), state());

    // The desktop freezes or crashes in the first seconds: nobody removes this file.
    const starting = GLib.build_filenamev([GLib.get_user_config_dir(), 'sharppaw', 'starting']);
    const there = () => GLib.file_test(starting, GLib.FileTest.EXISTS);
    const listed = () => new Gio.Settings({ schema_id: 'org.gnome.shell' }).get_strv('enabled-extensions').includes(ext.uuid);
    await again();
    this.check('starting: it is written down', there());
    await setOn(false);
    this.check('switched off normally: the note is gone', !there());
    GLib.file_set_contents(starting, '');
    await setOn(true); await wait(500);
    this.check('the desktop died during the last start: the kitten stays off, also at the next login', isOff() && !listed(), state());
    await setOn(true); await move(5);
    this.check('and it can be switched on again', isOn(), state());
    await wait(10500);
    this.check('after 10 seconds it counts as a good start', !there() && isOn());

    for (let i = 0; i < 40; i++) { Main.extensionManager.disableExtension(ext.uuid); await wait(15); Main.extensionManager.enableExtension(ext.uuid); await wait(15); }
    await wait(500); await move(5);
    this.check('switched off and on 40 times: still fine', isOn(), state());
    await setOn(false);
    this.check('then switched off: the normal pointer is back', isOff(), state());
  }
}
