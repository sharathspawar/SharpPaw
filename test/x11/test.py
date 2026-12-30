#!/usr/bin/env python3
"""Checks the installed package on a virtual X11 screen with XFCE's window manager.

Needs: xvfb xfwm4 xdotool x11-utils x11-xserver-utils imagemagick, and the package.
Pictures of what was on screen, pointer included, go to the folder given.
"""
import json, os, shutil, signal, subprocess, sys, tempfile, time

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
fb = tempfile.mkdtemp()
log = os.path.join(OUT, "sharppaw.log")
env = {**os.environ, "DISPLAY": ":77", "SHARPPAW_LOG": "1"}
env["XDG_CONFIG_HOME"] = tempfile.mkdtemp()  # nobody's real settings
env.pop("WAYLAND_DISPLAY", None)
env.pop("XDG_SESSION_TYPE", None)
results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print("PASS" if ok else "FAIL", name, info, flush=True)


def run(*cmd):
    return subprocess.run(cmd, env=env, capture_output=True, text=True)


def start(*cmd, **kw):
    return subprocess.Popen(cmd, env=env, **kw)


def mouse(*args):
    run("xdotool", *map(str, args))


def picture(name):
    # Xvfb keeps its screen, with the real pointer drawn in, in this file.
    path = os.path.join(OUT, name + ".png")
    subprocess.run(["convert", f"xwd:{fb}/Xvfb_screen0", path], check=True)
    return path


def pixels(path, x, y, r=9):
    raw = subprocess.run(["convert", path, "-crop", f"{2*r+1}x{2*r+1}+{x-r}+{y-r}", "+repage", "-depth", "8", "rgb:-"],
                         check=True, capture_output=True).stdout
    return [tuple(raw[i:i + 3]) for i in range(0, len(raw), 3)]


SPOT = 900, 560  # inside a white window, so the black arrow stands out


def arrow(name):  # is the normal pointer drawn at SPOT?
    return sum(max(p) < 40 for p in pixels(picture(name), SPOT[0] + 4, SPOT[1] + 8)) > 15


def seen_during(action):
    before = os.path.getsize(log)
    action()
    with open(log) as f:
        f.seek(before)
        rows = [json.loads(line) for line in f if line.startswith("{") and line.endswith("}\n")]
    return rows


def expect(name, wanted, action):
    seen = list(dict.fromkeys(r["action"] for r in seen_during(action)))
    check(name, wanted in seen, f"saw {','.join(seen)}")


def glide(x1, y1, x2, y2, ms):
    n = max(1, ms // 12)
    for i in range(1, n + 1):
        mouse("mousemove", round(x1 + (x2 - x1) * i / n), round(y1 + (y2 - y1) * i / n))
        time.sleep(0.008)


xvfb = start("Xvfb", ":77", "-screen", "0", "1280x800x24", "-fbdir", fb)
time.sleep(1.5)
start("xfwm4", "--compositor=on", stderr=subprocess.DEVNULL)
time.sleep(2)
target = start("xev", "-geometry", "900x500+150+150", "-event", "button", stdout=open(os.path.join(OUT, "clicks.log"), "w"))
time.sleep(1)
run("xsetroot", "-cursor_name", "left_ptr")

mouse("mousemove", *SPOT)
time.sleep(0.5)
check("normal pointer at the start", arrow("1-before"))

app = start("sharppaw", "login", stdout=open(log, "w"), stderr=subprocess.STDOUT)
time.sleep(3)
check("the first login switches it on", app.poll() is None, open(log).read()[:300] if app.poll() is not None else "")
check("real pointer hidden", not arrow("2-on"))
r, g, b = pixels(os.path.join(OUT, "2-on.png"), *SPOT, 0)[0]
check("red dot on the pointer", r > 200 and g < 80 and b < 80, (r, g, b))

mouse("mousemove", 300, 400)
time.sleep(3)
def walk_and_stop():
    glide(300, 400, 420, 400, 1500)
    time.sleep(1.2)


seen = [r["action"] for r in seen_during(walk_and_stop)]
check("slow move: walk", "walk" in seen, f"saw {','.join(dict.fromkeys(seen))}")
check("stop: catch", "walk" in seen and "catch" in seen[seen.index("walk"):])
expect("fast move: run", "run", lambda: (glide(420, 400, 950, 420, 200), time.sleep(0.3)))
time.sleep(2)
for button, action in ((1, "pawLeft"), (3, "pawRight"), (2, "bothPaws")):
    def click():
        mouse("mousedown", button); time.sleep(0.1); mouse("mouseup", button); time.sleep(0.9)
    expect(f"button {button}: {action}", action, click)
clicks = open(os.path.join(OUT, "clicks.log")).read().count("ButtonPress event")
# xdotool can also click where the kitten's window is: nothing may block it
mouse("mousemove", 926, 410, "click", 1)
time.sleep(0.5)
after = open(os.path.join(OUT, "clicks.log")).read().count("ButtonPress event")
check("clicks reach the window below", clicks == 3 and after == 4, f"{after} of 4")

time.sleep(1.5)
mouse("mousedown", 1)
expect("hold and move: grab", "grab", lambda: glide(926, 410, 700, 450, 600))
picture("3-grab")
expect("let go: drop", "drop", lambda: (mouse("mouseup", 1), time.sleep(0.3)))
time.sleep(1.5)
mouse("mousedown", 1)
expect("hold still: cuddle", "cuddle", lambda: time.sleep(1.4))
picture("4-cuddle")
mouse("mouseup", 1)
time.sleep(1)


def zigzag():
    x = 700
    for i in range(6):
        to = 810 if i % 2 == 0 else 700
        glide(x, 450, to, 450 - i * 8, 130)
        x = to


expect("zig-zag: hop", "hop", zigzag)
expect("rest: chase the ball", "chase", lambda: time.sleep(4))
picture("5-chase")

cover = start("xev", "-geometry", "700x500+400+200", "-event", "button", stdout=subprocess.DEVNULL)
time.sleep(1.5)
r, g, b = pixels(picture("6-new-window"), 700, 410, 0)[0]
check("dot stays above a new window", r > 200 and g < 80, (r, g, b))
cover.kill()

run("sharppaw", "off")
try:
    app.wait(5)
except subprocess.TimeoutExpired:
    pass
check("off: it stops", app.poll() is not None)
run("sharppaw", "login")  # returns at once if it stays off, see the next check
check("off: the next login leaves it off", not subprocess.run(["pgrep", "-f", "sharppaw/linux/overlay"]).returncode == 0)
mouse("mousemove", *SPOT)
time.sleep(0.7)
check("off: real pointer is back", arrow("7-off"))

app = start("sharppaw", stdout=open(log, "w"), stderr=subprocess.STDOUT, start_new_session=True)
time.sleep(2.5)
hidden = not arrow("8-on-again")
subprocess.run(["pkill", "-9", "-f", "sharppaw/linux/overlay"])
time.sleep(1)
check("after a crash the real pointer is back", hidden and arrow("9-crash"))

# An error while it runs: a copy of the app that fails as soon as the kitten has to follow.
broken = os.path.join(tempfile.mkdtemp(), "sharppaw")
shutil.copytree("/usr/share/sharppaw", broken)
# gjs before 1.68 runs overlay-classic.js, which has the brain inside.
old = int(run("gjs", "--version").stdout.split(".")[1]) < 68
overlay = os.path.join(broken, "linux", "overlay-classic.js" if old else "overlay.js")
brain = overlay if old else os.path.join(broken, "src", "brain.js")
code, line = open(brain).read(), "  const busy = "
assert code.count(line) == 1
with open(brain, "w") as f:
    f.write(code.replace(line, "  if (distance > 100) throw new Error('made by the test');\n" + line))
env["GDK_BACKEND"] = "x11"
app = start("gjs", *([] if old else ["-m"]), overlay, "on", stdout=open(log, "w"), stderr=subprocess.STDOUT)
time.sleep(2.5)
hidden = not arrow("10-before-error")
mouse("mousemove", 300, 300)
time.sleep(0.5)
mouse("mousemove", *SPOT)
try:
    app.wait(5)
except subprocess.TimeoutExpired:
    pass
time.sleep(0.5)
check("after an error it stops and the real pointer is back", hidden and app.poll() == 1 and arrow("11-error"),
      f"hidden before: {hidden}, exit code: {app.poll()}")
if app.poll() is None:
    app.kill()

for p in (target, xvfb):
    p.send_signal(signal.SIGTERM)
print(f"{sum(results)} of {len(results)} passed")
sys.exit(0 if all(results) else 1)
