"""Checks the installed SharpPaw.exe on a Windows machine nobody is using.

It moves the real mouse. Usage: python test.py SharpPaw.exe PICTURE_FOLDER
Needs Pillow and psutil.
"""
import ctypes, json, os, subprocess, sys, time, winreg
from ctypes import wintypes
import psutil
from PIL import Image, ImageGrab

EXE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
LOG = os.path.abspath(os.path.join(OUT, "sharppaw.log"))
user32, gdi32 = ctypes.windll.user32, ctypes.windll.gdi32
for f in (user32.LoadCursorW, user32.GetDC, gdi32.CreateCompatibleDC, gdi32.CreateDIBSection, gdi32.SelectObject):
    f.restype = ctypes.c_void_p
user32.LoadCursorW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
user32.DrawIconEx.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint]
gdi32.CreateCompatibleDC.argtypes = [ctypes.c_void_p]
gdi32.CreateDIBSection.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_uint, ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p, ctypes.c_uint]
gdi32.SelectObject.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
results = []


def check(name, ok, info=""):
    results.append(bool(ok))
    print("PASS" if ok else "FAIL", name, info, flush=True)


def starts_with_windows():
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run") as key:
        count = winreg.QueryInfoKey(key)[1]
        return any("SharpPaw.exe" in str(winreg.EnumValue(key, i)[1]) for i in range(count))


def shape(cursor_id):
    """The pointer Windows shows for this id, drawn on grey."""
    n = 32
    header = (ctypes.c_int32 * 10)(40, n, -n, 1 | (32 << 16), 0, 0, 0, 0, 0, 0)
    bits = ctypes.c_void_p()
    dc = gdi32.CreateCompatibleDC(None)
    bitmap = gdi32.CreateDIBSection(dc, header, 0, ctypes.byref(bits), None, 0)
    gdi32.SelectObject(dc, bitmap)
    ctypes.memset(bits, 0x80, n * n * 4)
    user32.DrawIconEx(dc, 0, 0, user32.LoadCursorW(None, cursor_id), n, n, 0, None, 3)
    return Image.frombuffer("RGB", (n, n), ctypes.string_at(bits, n * n * 4), "raw", "BGRX", 0, 1).copy()


IDS = {"arrow": 32512, "text": 32513, "hand": 32649}


def dots():  # how many of these pointers are the red dot now?
    count = 0
    for i in IDS.values():
        r, g, b = shape(i).getpixel((16, 16))
        count += r > 180 and g < 90 and b < 90
    return count


def normal_back(name, seconds=5):
    """No dot any more, and the arrow looks as it did at the start."""
    ok = wait_for(lambda: dots() == 0, seconds)
    now = shape(IDS["arrow"])
    side = Image.new("RGB", (64, 32))
    side.paste(normal, (0, 0)); side.paste(now, (32, 0))
    side.resize((512, 256), Image.NEAREST).save(os.path.join(OUT, f"arrow-{name}.png"))
    a, b = normal.tobytes(), now.tobytes()
    different = sum(abs(x - y) > 60 for x, y in zip(a, b)) / len(a)
    return ok and different < 0.1, f"{dots()} dots left, {different:.1%} of the arrow differs"


def picture(name):
    image = ImageGrab.grab()
    p = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(p))
    image.save(os.path.join(OUT, name + ".png"))
    return image, p.x, p.y


def kitten(image, x, y):  # counts pixels in the kitten's blue-grey
    box = image.convert("RGB").crop((x - 90, y - 80, x + 90, y + 40))
    data = box.tobytes()
    return sum(1 for i in range(0, len(data), 3)
               if abs(data[i] - 103) < 14 and abs(data[i + 1] - 117) < 14 and abs(data[i + 2] - 139) < 16)


def seen_during(action):
    before = os.path.getsize(LOG)
    action()
    with open(LOG) as f:
        f.seek(before)
        return list(dict.fromkeys(json.loads(line)["action"] for line in f if line.endswith("}\n")))


def expect(name, wanted, action):
    seen = seen_during(action)
    check(name, wanted in seen, f"saw {','.join(seen)}")


def move(x, y):
    user32.SetCursorPos(round(x), round(y))


def glide(x1, y1, x2, y2, ms):
    start = time.perf_counter()
    while (k := (time.perf_counter() - start) * 1000 / ms) < 1:
        move(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k)
        time.sleep(0.008)
    move(x2, y2)


def button(flag):
    user32.mouse_event(flag, 0, 0, 0, 0)


LEFT, RIGHT, MIDDLE = (2, 4), (8, 16), (32, 64)


def click(which):
    button(which[0]); time.sleep(0.1); button(which[1]); time.sleep(0.9)


def start(*args):
    return subprocess.Popen([EXE, *args], env={**os.environ, "SHARPPAW_LOG": LOG})


def wait_for(test, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if test():
            return True
        time.sleep(0.25)
    return False


# A plain window to click on, that also counts the clicks that reach it.
counter = os.path.abspath(os.path.join(OUT, "clicks.txt"))
target = subprocess.Popen([sys.executable, "-c", f"""
import tkinter as tk
w = tk.Tk(); w.geometry('860x560+60+60'); w.configure(bg='#d3e0d6'); w.attributes('-topmost', True)
def hit(e): open({counter!r}, 'a').write('x')
for b in (1, 2, 3): w.bind(f'<Button-{{b}}>', hit)
w.mainloop()"""])
time.sleep(3)
clicks = lambda: os.path.getsize(counter) if os.path.exists(counter) else 0

move(300, 400)
normal = shape(IDS["arrow"])
check("normal pointer at the start", dots() == 0)
app = start()
check("the dot replaces arrow, text and hand pointers", wait_for(lambda: dots() == 3), f"{dots()} of 3")
check("running", wait_for(lambda: os.path.exists(LOG)) and app.poll() is None)
time.sleep(3)
check("it will start with Windows", starts_with_windows())
image, x, y = picture("1-on")
check("the kitten is on the screen", kitten(image, x, y) > 150, f"{kitten(image, x, y)} pixels")

expect("slow move: walk", "walk", lambda: glide(300, 400, 430, 400, 1600))
expect("stop: catch", "catch", lambda: time.sleep(1.2))
expect("fast move: run", "run", lambda: (glide(430, 400, 860, 420, 200), time.sleep(0.4)))
time.sleep(2)
before = clicks()
expect("left click: pawLeft", "pawLeft", lambda: click(LEFT))
expect("right click: pawRight", "pawRight", lambda: click(RIGHT))
expect("middle click: bothPaws", "bothPaws", lambda: click(MIDDLE))
move(836, 408)  # on top of the kitten
time.sleep(0.1)
button(2); button(4)
time.sleep(1.5)
check("clicks reach the window below", clicks() - before == 4, f"{clicks() - before} of 4")
button(2)
expect("hold and move: grab", "grab", lambda: glide(836, 408, 600, 450, 600))
picture("2-grab")
expect("let go: drop", "drop", lambda: (button(4), time.sleep(0.3)))
time.sleep(1.5)
button(2)
expect("hold still: cuddle", "cuddle", lambda: time.sleep(1.4))
picture("3-cuddle")
button(4)
time.sleep(1)


def zigzag():
    x = 600
    for i in range(6):
        to = 710 if i % 2 == 0 else 600
        glide(x, 450 - i * 8, to, 442 - i * 8, 130)
        x = to


expect("zig-zag: hop", "hop", zigzag)
expect("rest: chase the ball", "chase", lambda: time.sleep(4))
picture("4-chase")

start()  # starting it again switches it off
check("off: it stops", wait_for(lambda: app.poll() is not None))
check("off: the normal pointer is back", *normal_back("off"))

login = start("--login")
check("off: the next login leaves it off", wait_for(lambda: login.poll() is not None) and dots() == 0)

app = start()
wait_for(lambda: dots() == 3)
app.kill()
check("after a crash the normal pointer is back", *normal_back("crash"))
subprocess.run(["taskkill", "/F", "/IM", os.path.basename(EXE)], capture_output=True)

# Breaking it on purpose: the screen must stay usable, and the pointer visible.
def parts(kind):  # the helper programs of SharpPaw: gpu-process, renderer, restore.js
    found = []
    for p in psutil.process_iter(["name", "cmdline"]):
        if p.info["name"] == os.path.basename(EXE) and any(kind in a for a in p.info["cmdline"] or []):
            found.append(p)
    return found


def kill(kind):
    for p in parts(kind):
        try:
            p.kill()
        except psutil.NoSuchProcess:
            pass


def window_visible(name):  # is the plain test window still on the screen, not covered by black?
    image = picture(name)[0].convert("RGB")
    spots = [image.getpixel((x, y)) for x in range(100, 900, 40) for y in range(120, 600, 40)]
    good = sum(abs(r - 0xD3) < 12 and abs(g - 0xE0) < 12 and abs(b - 0xD6) < 12 for r, g, b in spots)
    return good / len(spots)


def switch_on():
    move(500, 400)
    p = start()
    ok = wait_for(lambda: dots() == 3)
    time.sleep(3)
    return p, ok


def kitten_here(name):
    image, x, y = picture(name)
    return kitten(image, x, y)


def stop_all():
    subprocess.run(["taskkill", "/F", "/IM", os.path.basename(EXE)], capture_output=True)
    time.sleep(1)


app, ok = switch_on()
print("INFO parts:", len(parts("--type=gpu-process")), "gpu,", len(parts("--type=renderer")), "renderer,", len(parts("restore.js")), "helper", flush=True)
kill("--type=renderer")
time.sleep(4)
check("the drawing part crashes: the kitten comes back", ok and kitten_here("5-renderer") > 150, f"{kitten_here('5-renderer')} pixels")
check("the drawing part crashes: the screen stays visible", window_visible("5-renderer") > 0.8)

def show(when):
    print("INFO", when, "gpu:", [(p.pid, p.status()) for p in parts("--type=gpu-process")], "renderer:", [p.pid for p in parts("--type=renderer")],
          "app:", app.poll(), "log:", os.path.getsize(LOG), open(LOG + ".problems").read().splitlines()[-4:] if os.path.exists(LOG + ".problems") else "no problems noted", flush=True)


show("before")
kill("--type=gpu-process")
time.sleep(1)
wait_for(lambda: parts("--type=gpu-process") and dots() == 3, 15)
time.sleep(4)
show("after one")
check("the graphics part crashes once: the kitten comes back", kitten_here("6-gpu") > 150, f"{kitten_here('6-gpu')} pixels")
for i in range(5):
    if not wait_for(lambda: parts("--type=gpu-process"), 10):
        break  # it gave up
    time.sleep(1.5)
    kill("--type=gpu-process")
    time.sleep(1.5)
    show(f"after {i + 2}")
check("the graphics part keeps crashing: it gives up, the normal pointer is back", *normal_back("gpu", 10))
check("the graphics part keeps crashing: it does not start again by itself", not wait_for(lambda: dots() > 0, 6))
seen = window_visible("6-gpu-many")
check("the graphics part keeps crashing: the screen stays visible", seen > 0.8, f"{seen:.0%} visible")
stop_all()

app, ok = switch_on()
main = psutil.Process(app.pid)
main.suspend()
before = clicks()
move(520, 420); button(2); button(4)
time.sleep(1)
check("frozen: clicks still reach the window below", clicks() - before == 1 and window_visible("7-frozen") > 0.8, f"{clicks() - before} of 1")
check("frozen: the normal pointer comes back by itself", *normal_back("frozen-alone", 10))
main.resume()
check("it goes on: the dot is back", wait_for(lambda: dots() == 3, 5))
main.suspend()
main.kill()
check("frozen, then ended in the task manager: the normal pointer is back", *normal_back("frozen"))
stop_all()

app, ok = switch_on()
kill("restore.js")
time.sleep(1)
check("the helper is killed: a new one takes over", wait_for(lambda: len(parts("restore.js")) > 0, 5))
stop_all()

app, ok = switch_on()
for p in parts("restore.js"):
    p.suspend()
stop_all()  # the app and its helper die at the same moment, so nobody can put the pointer back
check("everything killed at once: there is still a pointer, the dot", dots() in (0, 3), f"{dots()} dots")
app, ok = switch_on()
start()
check("everything killed at once: on and off brings the normal pointer back", wait_for(lambda: app.poll() is not None) and normal_back("all")[0])
stop_all()

# Another screen size and back, like plugging in a projector.
class DEVMODE(ctypes.Structure):
    _fields_ = [("name", ctypes.c_wchar * 32), ("a", ctypes.c_ushort * 2), ("size", ctypes.c_ushort), ("extra", ctypes.c_ushort),
                ("fields", ctypes.c_ulong), ("b", ctypes.c_byte * 16), ("c", ctypes.c_short * 5), ("form", ctypes.c_wchar * 32),
                ("log", ctypes.c_ushort), ("bits", ctypes.c_ulong), ("width", ctypes.c_ulong), ("height", ctypes.c_ulong), ("rest", ctypes.c_ulong * 10)]


def modes():
    found, i, m = [], 0, DEVMODE()
    m.size = ctypes.sizeof(m)
    while user32.EnumDisplaySettingsW(None, i, ctypes.byref(m)):
        found.append((m.width, m.height)); i += 1
    return found


def resize(w, h):
    m = DEVMODE(); m.size = ctypes.sizeof(m)
    user32.EnumDisplaySettingsW(None, -1, ctypes.byref(m))
    m.width, m.height, m.fields = w, h, 0x180000
    return user32.ChangeDisplaySettingsW(ctypes.byref(m), 0)


size = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
other = next((m for m in dict.fromkeys(modes()) if m != size and m[0] >= 1000), None)
print("INFO screen", size, "other", other, flush=True)
if other:
    app, ok = switch_on()
    done = resize(*other)
    time.sleep(4)
    now = user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
    move(500, 400); time.sleep(2)
    check("another screen size: the kitten and the dot are there", done == 0 and now == other and dots() == 3 and kitten_here("8-size") > 150,
          f"{now}, {dots()} dots, {kitten_here('8-size')} pixels")
    resize(*size)
    time.sleep(4)
    move(500, 400); time.sleep(2)
    check("the old screen size again: still there", dots() == 3 and kitten_here("9-size-back") > 150 and window_visible("9-size-back") > 0.8)
    start()
    check("switched off after that: the normal pointer is back", wait_for(lambda: app.poll() is not None) and normal_back("size")[0])
    stop_all()

for _ in range(5):
    app = start()
    wait_for(lambda: dots() == 3, 10)
    start()
    wait_for(lambda: app.poll() is not None, 10)
check("on and off 5 times: the normal pointer is back", *normal_back("many"))
stop_all()

app = start()
on = wait_for(lambda: dots() == 3)
uninstaller = os.path.join(os.path.dirname(EXE), "Uninstall SharpPaw.exe")
subprocess.run([uninstaller, "/S"])
gone = wait_for(lambda: not os.path.exists(EXE), 40)
check("uninstall removes it", on and gone)
check("uninstall: it no longer starts with Windows", not starts_with_windows())
check("uninstall leaves the normal pointer", *normal_back("uninstall"))
target.kill()
print(f"{sum(results)} of {len(results)} passed")
sys.exit(0 if all(results) else 1)
