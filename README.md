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
| Rest | Chases a ball, sits after 10 s, sleeps after 25 s |
| Small shake / hard shake | Purrs / gets dizzy |

## Install

Needs GNOME Shell 50. Tested only on Ubuntu with Wayland.

```bash
git clone https://github.com/sharathspawar/SharpPaw.git
cd SharpPaw
mkdir -p ~/.local/share/gnome-shell/extensions
ln -s "$PWD" ~/.local/share/gnome-shell/extensions/kitten-cursor@local
```

Log out and back in, then switch it on:

```bash
gnome-extensions enable kitten-cursor@local
```

To get the normal pointer back:

```bash
gnome-extensions disable kitten-cursor@local
```

## Try it in a browser

`npm start`, then open http://127.0.0.1:8123. It shows every action and what the kitten is thinking. Needs Python 3.

## Change how it behaves

- `src/brain.js` decides what the kitten does. The limits are at the top. Saving the file updates the desktop kitten straight away.
- `src/kitten.js` holds its size and speed, `src/actions.js` its movements and `src/cat.js` its looks. These need a logout.

Run the tests with `npm test` (needs Node.js).

## Known limits

- The dot replaces every pointer shape, so there is no text cursor or resize arrow.
- It uses extra CPU while the mouse moves, and so some battery.
- A very quick tap can be missed by the paw animation. The click itself still works.

## License

Not open source. All rights reserved: you can read the code here, but please ask before you use, copy or change it. See [LICENSE](LICENSE).
