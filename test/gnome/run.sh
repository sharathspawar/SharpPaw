#!/bin/bash
# Checks the extension in an invisible, throwaway GNOME session.
#   test/gnome/run.sh           tests this folder (safe on your own computer)
#   test/gnome/run.sh package   tests the installed package; run as root in a container
# GNOME before 45 needs OLD_TESTS, a folder with driver.js and window.js from linux/classic/build.js.
set -u
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
mode=${1:-folder}
new=sharppaw@sharathspawar.github.io classic=sharppaw-classic@sharathspawar.github.io
major=$(gnome-shell --version | sed 's/[^0-9]*\([0-9]*\).*/\1/')
uuid=$new other=$classic type=wayland window="gjs -m $here/window.js"
if [ "$major" -lt 45 ]; then
  [ "$mode" = package ] || { echo "This folder needs GNOME 45 or later."; exit 2; }
  uuid=$classic other=$new
fi
if [ "$major" -lt 40 ]; then type=x11 window="gjs $OLD_TESTS/window.js"; fi # it cannot run without a screen
if [ -z "${INSIDE:-}" ]; then
  if [ "$mode" = package ]; then
    [ -f /.dockerenv ] || { echo "The package test is only for a throwaway container."; exit 2; }
    # GNOME needs these, and a container does not have them yet
    mkdir -p -m 1777 /tmp/.X11-unix; mkdir -p /run/dbus
    rm -rf /run/systemd/seats # without it GNOME does not look for a login service
    [ -S /run/dbus/system_bus_socket ] || dbus-daemon --system --fork
  fi
  tmp=$(mktemp -d); chmod 700 "$tmp"; mkdir -m 700 "$tmp/run"
  env -u WAYLAND_DISPLAY -u DISPLAY -u DBUS_SESSION_BUS_ADDRESS -u XDG_SESSION_ID \
    INSIDE=1 TMP="$tmp" HOME="$tmp" XDG_RUNTIME_DIR="$tmp/run" XDG_CONFIG_HOME="$tmp/config" XDG_CACHE_HOME="$tmp/cache" \
    XDG_DATA_HOME="$tmp/data" SHARPPAW_RESULT="$tmp/result" SHARPPAW_WINDOW="$window" XDG_SESSION_TYPE=$type \
    timeout -k 5 150 dbus-run-session -- "$here/run.sh" "$mode" 2>/dev/null
  code=$?; rm -rf "$tmp"; exit $code
fi

own=$XDG_DATA_HOME/gnome-shell/extensions
mkdir -p "$own"
if [ "$mode" = folder ]; then
  ln -s "$repo" "$own/$uuid"; sharppaw=$repo/linux/sharppaw
else
  sharppaw=sharppaw; system=/usr/share/gnome-shell/extensions/$uuid
fi
shell_on() {
  if [ $type = x11 ]; then gnome-shell --x11 >"$TMP/shell.log" 2>&1 & pid=$!
  else gnome-shell --headless --wayland --virtual-monitor 1280x800 >"$TMP/shell.log" 2>&1 & pid=$!; fi
  for _ in $(seq 40); do
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --timeout 5 \
      --method org.freedesktop.DBus.Properties.Get org.gnome.Shell ShellVersion >/dev/null 2>&1 && break
    kill -0 $pid 2>/dev/null || { echo "FAIL GNOME did not start"; tail -40 "$TMP/shell.log"; exit 1; }
    sleep 0.5
  done
  kill -0 $pid && echo "GNOME is up"
  sleep 3
}
shell_off() {
  kill $pid; for _ in $(seq 20); do kill -0 $pid 2>/dev/null || return 0; sleep 0.25; done
  kill -9 $pid
}
gnome-shell --version
if [ $type = x11 ]; then
  Xvfb :79 -screen 0 1280x800x24 >/dev/null 2>&1 & xvfb=$!
  trap 'kill $xvfb' EXIT
  export DISPLAY=:79; sleep 1.5
fi

if [ "$mode" = package ]; then # like a new user: GNOME was already running during the install
  mv "$system" "$TMP/away"; shell_on; mv "$TMP/away" "$system"
  $sharppaw login
  gsettings get org.gnome.shell enabled-extensions
  shell_off
  gsettings set org.gnome.shell enabled-extensions "[]"; rm -rf "$XDG_CONFIG_HOME/sharppaw" # a second new user
fi
cp -r "$here/driver" "$own/driver@sharppaw.test"
if [ "${TEST:-}" = crash ]; then cp "$here/crash.js" "$own/driver@sharppaw.test/extension.js"; fi
if [ "$major" -lt 45 ]; then cp "$OLD_TESTS/${TEST:-driver}.js" "$own/driver@sharppaw.test/extension.js"; fi
shell_on
gsettings set org.gnome.shell welcome-dialog-last-shown-version 99 2>/dev/null
said=$($sharppaw login) # the first login switches it on
case "$said" in *"Log out"*) early="FAIL asks for a new login that is not needed: $said" ;; *) early="PASS no needless request to log out" ;; esac
gnome-extensions enable driver@sharppaw.test
for _ in $(seq 120); do grep -q DONE "$SHARPPAW_RESULT" 2>/dev/null && break; sleep 0.5; done
echo "$early" >>"$SHARPPAW_RESULT"; cat "$SHARPPAW_RESULT"
grep -q DONE "$SHARPPAW_RESULT" || echo "FAIL no result"
expect() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1" | tee -a "$SHARPPAW_RESULT"; fi; }
is_on() { case "$(gsettings get org.gnome.shell enabled-extensions)" in *"$uuid"*) echo yes ;; *) echo no ;; esac; }
if [ "${TEST:-}" = crash ]; then # the same with a real kill, and with a damaged copy
  rm -r "$own/driver@sharppaw.test"
  gnome-extensions enable "$uuid"; gsettings set org.gnome.shell disable-user-extensions true; $sharppaw login
  expect "GNOME switched all extensions off after a crash: we do not switch them on" true "$(gsettings get org.gnome.shell disable-user-extensions)"
  gsettings set org.gnome.shell disable-user-extensions false
  gnome-extensions disable "$uuid"; gnome-extensions enable "$uuid"; sleep 1
  expect "it runs again" yes "$(is_on)"
  kill -9 $pid; wait $pid 2>/dev/null; sleep 1 # killed within 10 seconds
  shell_on; expect "GNOME killed right after the start: at the next login the kitten is off" no "$(is_on)"
  gnome-extensions enable "$uuid"; sleep 12; kill -9 $pid; wait $pid 2>/dev/null; sleep 1
  shell_on; expect "GNOME killed later: at the next login the kitten is on" yes "$(is_on)"
  shell_off; rm -f "$own/$uuid"; mkdir "$own/$uuid"
  if [ "$mode" = folder ]; then cp "$repo/metadata.json" "$own/$uuid"; else cp "$system/metadata.json" "$own/$uuid"; fi
  echo 'this is not a program (' >"$own/$uuid/extension.js"
  shell_on; expect "damaged files: GNOME still starts" yes "$(kill -0 $pid && echo yes)"
fi
$sharppaw off; $sharppaw login; sleep 1
case "$(gsettings get org.gnome.shell enabled-extensions)" in
  *"$uuid"*) echo "FAIL switched off, but the next login brought it back" | tee -a "$SHARPPAW_RESULT" ;;
  *) echo "PASS switched off stays off at the next login" ;;
esac
# Does the kitten start at login? $1 is what drew it last time, empty for 0.1.0.
on() {
  rm -f "$XDG_CONFIG_HOME/sharppaw/used"; echo on >"$XDG_CONFIG_HOME/sharppaw/state"
  if [ -n "$1" ]; then echo "$1" >"$XDG_CONFIG_HOME/sharppaw/used"; fi
  gsettings set org.gnome.shell enabled-extensions "[]"
  $sharppaw login; sleep 1; is_on
}
expect "used on X11 until now: it starts in GNOME" yes "$(on x11 | tail -1)"
expect "switched off in GNOME's own settings: it stays off" no "$(on "$uuid" | tail -1)"
if [ "$major" -lt 45 ]; then expect "0.1.0 on X11, then updated: it starts" yes "$(on '' | tail -1)"
else expect "0.1.0, then switched off in GNOME's own settings: it stays off" no "$(on '' | tail -1)"; fi
if [ "$mode" = package ]; then # as if the system was upgraded and now needs the other extension
  echo on >"$XDG_CONFIG_HOME/sharppaw/state"; echo "$other" >"$XDG_CONFIG_HOME/sharppaw/used"
  gsettings set org.gnome.shell enabled-extensions "['$other']"
  $sharppaw login; sleep 1
  list=$(gsettings get org.gnome.shell enabled-extensions)
  case "$list" in
    *"'$other'"*) echo "FAIL after an upgrade the wrong extension is still on: $list" | tee -a "$SHARPPAW_RESULT" ;;
    *"'$uuid'"*) echo "PASS after an upgrade it moves to the right extension" ;;
    *) echo "FAIL after an upgrade the kitten is gone: $list" | tee -a "$SHARPPAW_RESULT" ;;
  esac
fi
shell_off
grep -iE "sharppaw|kitten|JS ERROR" "$TMP/shell.log" | head
grep -q DONE "$SHARPPAW_RESULT" 2>/dev/null && ! grep -q FAIL "$SHARPPAW_RESULT"
code=$?; [ $code = 0 ] || tail -40 "$TMP/shell.log"
exit $code
