// A full-screen window that writes down what the mouse did to it.
import Gdk from 'gi://Gdk?version=3.0';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=3.0';

Gtk.init(null);
const seen = { clicks: 0, moves: 0, scrolls: 0 };
const save = () => GLib.file_set_contents(ARGV[0], JSON.stringify(seen));
const win = new Gtk.Window({ title: 'SharpPaw test' });
const box = new Gtk.EventBox();
const { BUTTON_PRESS_MASK, POINTER_MOTION_MASK, SCROLL_MASK, SMOOTH_SCROLL_MASK } = Gdk.EventMask;
box.add_events(BUTTON_PRESS_MASK | POINTER_MOTION_MASK | SCROLL_MASK | SMOOTH_SCROLL_MASK);
for (const [signal, name] of [['button-press-event', 'clicks'], ['motion-notify-event', 'moves'], ['scroll-event', 'scrolls']]) {
  box.connect(signal, () => { seen[name]++; save(); return false; });
}
win.add(box);
win.fullscreen();
win.show_all();
save();
Gtk.main();
