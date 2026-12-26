# SharpPaw

Turns the Ubuntu mouse pointer into a red laser dot, chased by an animated kitten.

![The kitten follows the laser dot, catches it, purrs, paws at it and cuddles a ball of yarn](docs/demo.gif)

The dot marks the exact click point, so small text stays easy to point at. The kitten follows a little slower and stops beside it.

| You | Kitten |
|---|---|
| Move | Walks, or runs when it is far behind |
| Stop | Catches the laser |
| Zig-zag | Jumps after it |
| Click | Reaches a paw to the laser (middle click: both paws) |
| Hold and move, then let go | Carries a ball of yarn, then drops it |
| Hold still | Cuddles the yarn |
| Rest | Chases a ball, sits after 6 s, sleeps (zzz) after 8 s |
| Small shake / hard shake | Purrs / gets dizzy |

## Install on Linux

| Desktop | Works? |
|---|---|
| GNOME 45 to 50 (Ubuntu, Fedora) | Yes |
| XFCE, Cinnamon, MATE, KDE Plasma on X11 | Yes, with window effects (compositing) on |
| Other desktops on Wayland | No, Wayland does not let an app follow the pointer there |

Get the `.deb` or `.rpm` from the [releases page](https://github.com/sharathspawar/SharpPaw/releases), then:

```bash
sudo apt install ./sharppaw_*_all.deb        # Ubuntu, Debian, Mint
sudo dnf install ./sharppaw-*.noarch.rpm     # Fedora
sharppaw on
```

On GNOME, log out and back in once after the first `sharppaw on`. `sharppaw off` brings the normal pointer back. While it is on, it also starts by itself at login. SharpPaw in the app menu does the same as typing `sharppaw`: it switches between on and off.

To build the packages yourself: `sudo apt install rpm`, then `linux/build.sh`. The files land in `dist/`.

## Work on it (GNOME)

Run it straight from this folder:

```bash
git clone https://github.com/sharathspawar/SharpPaw.git
cd SharpPaw
mkdir -p ~/.local/share/gnome-shell/extensions
ln -s "$PWD" ~/.local/share/gnome-shell/extensions/sharppaw@sharathspawar.github.io
```

Log out and back in, then run `gnome-extensions enable sharppaw@sharathspawar.github.io`.

## Try it in a browser

`npm start`, then open http://127.0.0.1:8123. It shows every action and what the kitten is thinking. Needs Python 3.

## Change how it behaves

- `src/brain.js` decides what the kitten does. The limits are at the top. Saving the file updates the desktop kitten straight away.
- `src/kitten.js` holds its size and speed, `src/actions.js` its movements and `src/cat.js` its looks. These need a logout.

## Tests

- `npm test`: what the kitten decides to do (needs Node.js).
- `test/gnome/run.sh`: the GNOME extension, in an invisible session with a simulated mouse.
- `test/x11/test.py`: the installed package on a virtual X11 screen.

GitHub runs all of them on every pull request, GNOME 46 to 50 included.

## Known limits

- The dot replaces every pointer shape, so there is no text cursor or resize arrow.
- It uses extra CPU while the mouse moves, and so some battery.
- A very quick tap can be missed by the paw animation. The click itself still works.

## License

[MIT](LICENSE)
