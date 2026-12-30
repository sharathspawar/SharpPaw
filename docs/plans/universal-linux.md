# Plan: SharpPaw on every Linux desktop we can reach

Status: waiting for approval. No code before that. Each phase is its own PR.

Decided by Sharath, 28 Dec 2026:
- Ubuntu 20.04 is the oldest supported version.
- Where chasing is impossible, a pointer theme shows the red dot with the kitten beside it, using all its animations. It is built last.

## Problem
SharpPaw 0.1.0 runs on GNOME 45 to 50, and on other desktops only under X11. People on an older or newer Linux install it and get no kitten.

| Who | What happens today |
|---|---|
| Ubuntu 22.04, Debian 12 (GNOME 42, 43) on Wayland | "This desktop is not supported on Wayland" |
| Ubuntu 22.04 and Mint 21 on X11 | **Crash on the first frame, with the real pointer already hidden** (see phase 0) |
| Ubuntu 26.10 (GNOME 51) | GNOME refuses the extension, because `metadata.json` stops at 50 |
| KDE Plasma, Sway, Hyprland, COSMIC on Wayland | Not supported |

## How many people

Share of Ubuntu computers seen by the [French Ubuntu download server](https://fr.archive.ubuntu.com/stats/stats_of_day-1.html), average of 30 Nov to 27 Dec 2026, about 1.3 million computers a day:

| Ubuntu | Share | This version and newer | GNOME | SharpPaw 0.1.0 |
|---|---|---|---|---|
| 26.04 | 11.8% | 12% | 50 | Works |
| 24.04 | 39.3% | 52% | 46 | Works |
| 22.04 | 31.8% | 84% | 42 | No |
| 20.04 | 10.0% | 94% | 3.36 | No |
| 18.04 | 3.0% | 97% | 3.28 | No, and left out |

The numbers include servers and come from one country, so they are a guide and not a count of desktops.

## Causes
1. **Newer JavaScript than old systems have.** `src/player.js` uses `Object.hasOwn`, which arrived in engine 92. Ubuntu 22.04 has 91. Ubuntu 20.04 has no `import` in GNOME's JavaScript at all.
2. **GNOME 45 changed how extensions load.** One `extension.js` cannot serve both sides of that change.
3. **Wayland hides the pointer position from apps.** Each desktop has its own way around it, or none.

## Phases

| Phase | Adds | How |
|---|---|---|
| 0. Hotfix (merged, #13) | Ubuntu 22.04 and Mint 21 on X11 | Replace `Object.hasOwn`. If a frame fails, `overlay.js` quits, which brings the pointer back. |
| 1. New GNOME | GNOME 51 | Add it to `metadata.json` and test on Ubuntu 26.10 |
| 2. Old GNOME (merged, #14) | GNOME 3.36 to 44: Ubuntu 20.04 and 22.04, Debian 11 and 12 | A second extension, built from the same code for the older engine. The X11 version gets the same build. |
| 3. KDE | Plasma 5.27 and later on Wayland | A KWin script. KWin tells scripts where the pointer is (`workspace.cursorPos`). |
| 4. Sway, Hyprland, COSMIC | Recent versions on Wayland | A see-through layer, plus the pointer position from the desktop: `hyprctl cursorpos`, or the cursor session in `ext-image-copy-capture-v1` |
| 5. Everything else (last) | Any desktop that lets you choose a pointer theme | A pointer theme: the red dot with a small animated kitten beside it. It moves with the pointer but does not chase it. |
| Mac | macOS 15 and 26 | An experiment first, see [Mac](#mac-an-experiment-first). It does not wait for phases 3 to 5. |

Cut-off: Ubuntu 20.04, and other systems from the same time on (GNOME 3.36). Ubuntu 18.04 and older are left out.

Phase 2 does Ubuntu 22.04 first, because it has three times as many users as 20.04. Both use the same build.

### Expected limits in phases 3 and 4
- We have found no way to read mouse clicks there, so the kitten may chase, sit and sleep but not paw or carry yarn.
- The real pointer stays. A pointer theme can turn it into the red dot, as on Windows.
- Both start with a small experiment. If it fails, that desktop gets phase 5 instead.

### Phase 5: all the animations in a pointer theme
A pointer theme is a set of pictures and short loops, one for each pointer shape. It cannot see movement, clicks or rest. But the desktop and the apps change the shape by themselves, so each shape gets its own animations. All 16 are used:

| Pointer shape | When it shows | Kitten |
|---|---|---|
| Normal | Most of the time | A loop: idle, catch, sit, sleep |
| Link | Over something clickable | Left paw, right paw |
| Text | Over text | Sits still, so it does not distract |
| Busy in the background | An app is starting | Chases the ball |
| Wait | The app is busy | Runs |
| Open hand | Over something you can drag | Both paws |
| Closed hand, move | While dragging | Carries the yarn, cuddles it |
| Copy | Dropping makes a copy | Drops the yarn |
| Not allowed | You cannot drop or click here | Dizzy |
| Help | Over something with help | Purrs |
| Resize | At a window edge | Walks |
| Cross, zoom | Drawing and zooming | Hops |

- The pictures are made from `src/` by a script, so the kitten looks the same everywhere.
- The normal loop always plays the same way. The kitten may fall asleep while you move the mouse.
- Some apps draw their own pointer, or show only the first picture. The first picture of every loop must therefore look good by itself.
- Experiment first: how large a pointer can be before desktops cut it off or slow down, and whether the loops play smoothly.
- `sharppaw off` puts back the pointer theme and size the user had before.

## Mac: an experiment first
**Goal:** the same as on Windows: a red dot in place of the pointer, and the kitten running after it over every app.

The kitten's looks and behaviour (`src/`) and most of the Windows app (Electron) can be used again. iPhone and iPad are left out: apps there cannot draw over other apps.

| Question to answer | What we know | How sure |
|---|---|---|
| 1. Can the kitten float over every app and let clicks through? | Electron has the settings for it: [`setIgnoreMouseEvents`, `setAlwaysOnTop` and `setVisibleOnAllWorkspaces`](https://www.electronjs.org/docs/latest/api/browser-window) | Likely |
| 2. Can we read the pointer's position and buttons without asking the user for a permission? | [`NSEvent.pressedMouseButtons`](https://developer.apple.com/documentation/appkit/nsevent/pressedmousebuttons) gives the buttons. Apple's page names no permission, but does not rule one out. | To be tested |
| 3. Can the red dot replace the pointer? | Apple offers no official way for an app in the background | The hard part |

### Three ways to make the dot
| | Good | Bad |
|---|---|---|
| **A. Replace the pointer pictures (try first)** | The dot is the real pointer, as on Windows: no lag | Uses hidden Apple functions. [Mousecape](https://github.com/alexzielenski/Mousecape) works this way, and reports say its official version stopped working with macOS 26. |
| B. Hide the pointer and draw a dot | Close to the Linux version | Also needs a hidden function, and [the pointer comes back over the Dock](https://developer.apple.com/forums/thread/756199) |
| C. Keep the arrow and draw a red glow around it | Official functions only, so updates should not break it | The arrow stays visible |

If A fails on macOS 15 or 26, we use C. B is only a last try, because a pointer that comes and goes looks broken. MaCursor, a newer project like Mousecape, is GPL: we may learn from how it behaves, but not copy its code into SharpPaw (MIT).

### The experiment
1. A small test app on a branch that is never released, answering the three questions.
2. It runs on GitHub's `macos-15` and `macos-26` computers, which are [free for public projects](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Whether they allow screen pictures is not known yet.
3. One person with a real Mac tries it: Dock, menu bar, full-screen app, two screens, sleep and wake.
4. The answers go into this plan. The Mac version is built only after a new approval.

**Stop if** question 1 fails, or if question 2 needs a permission that lets an app watch the keyboard too. SharpPaw should never ask for that.

**Whatever happens,** quitting or crashing must bring the normal pointer back. The experiment checks this for A and B.

### Cost
Apple's developer programme is [99 USD a year](https://developer.apple.com/programs/whats-included/). Without it, macOS blocks the app until the user goes to System Settings, Privacy & Security, and chooses [Open Anyway](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unidentified-developer-mh40616/mac). The experiment does not need it. A release should have it.

## Options for phase 2

| | Good | Bad |
|---|---|---|
| A. Small old-style extension that loads `src/` with `import()` | No build step | GNOME 40 and later only, so not Ubuntu 20.04 or Debian 11 |
| **B. Build one older-style file from the same code (chosen)** | One source for every version, back to 3.36. The only one of A and B that reaches Ubuntu 20.04. | Adds a build tool (esbuild) |
| C. Separate copy for old systems | Simple to start | Two kittens to maintain |

Tried for B: esbuild turned the brain, the drawing and the movements into one 29 KB file for engine 68 (Ubuntu 20.04) and removed the newer syntax. It does not replace missing functions such as `Object.hasOwn`, so tests on real old systems are still needed.

## What the user does
Nothing new: `sudo apt install sharppaw`, log out and in. The `sharppaw` command picks the right version:

```
GNOME 45 and later   -> extension
GNOME 3.36 to 44     -> older-style extension
any other X11        -> overlay.js
KDE on Wayland       -> KWin script
Sway, Hyprland, ...  -> layer version
none of these        -> offers the pointer theme
```

## Files touched
`src/player.js`, `extension.js` (shared part moves to its own file), `metadata.json`, `linux/sharppaw`, `linux/overlay.js`, `linux/build.sh`, `test/gnome/`, `test/x11/`, `.github/workflows/linux.yml`, `README.md`. The Windows version uses `src/` too, so its tests run on every phase.

## Edge cases
- **Upgrading Ubuntu**, for example 22.04 to 24.04: the old extension stays chosen and the kitten disappears. At login, `sharppaw` must move the user to the right one and keep their on or off choice.
- **Version numbers:** GNOME 3.36 reads as "3" today. The check must understand both 3.36 and 42.
- **GNOME newer than we know:** say so, instead of asking for another logout.
- **Functions missing in old GNOME:** `global.compositor` (42) and `global.backend` (3.36).
- **Any failure:** the real pointer comes back.

## Tests
| Phase | Check |
|---|---|
| 0 | `test/x11/test.py` on Ubuntu 22.04. It must fail before the fix. Also: force an error and check that the pointer returns. |
| 1 | `test/gnome/run.sh package` on Ubuntu 26.10 |
| 2 | The same on Ubuntu 22.04 and Debian 12. Ubuntu 20.04 and Debian 11 need a virtual X11 screen, because their GNOME cannot run without one. Plus an upgrade from the old extension to the new one. |
| 3, 4 | The desktop in a virtual session with a simulated mouse, then one real computer |
| Mac | The three questions on macOS 15 and 26, then one real Mac |
| 5 | The theme loads, every shape has its animation, the click point is exactly on the dot in every picture, and `sharppaw off` restores the old theme |

Everything that works today must keep passing in every phase.

## Release and going back
One release per phase. If one goes wrong, revert its PR and release a higher version number, because apt does not go back to an older version by itself.

## Success
GNOME versions tested on every PR: 5 now (46 to 50), 10 after phase 2 (3.36, 3.38, 42, 43 and 51 added). Read in the Linux workflow on GitHub.
