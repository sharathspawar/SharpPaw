#!/bin/bash
# Checks the extension in an invisible, throwaway GNOME session.
#   test/gnome/run.sh           tests this folder (safe on your own computer)
#   test/gnome/run.sh package   tests the installed package; run as root in a container
set -u
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
mode=${1:-folder}
uuid=sharppaw@sharathspawar.github.io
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
    XDG_DATA_HOME="$tmp/data" SHARPPAW_RESULT="$tmp/result" SHARPPAW_WINDOW="$here/window.js" XDG_SESSION_TYPE=wayland \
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
  gnome-shell --headless --wayland --virtual-monitor 1280x800 >"$TMP/shell.log" 2>&1 & pid=$!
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

if [ "$mode" = package ]; then # like a new user: GNOME was already running during the install
  mv "$system" "$TMP/away"; shell_on; mv "$TMP/away" "$system"
  $sharppaw login
  gsettings get org.gnome.shell enabled-extensions
  shell_off
  gsettings set org.gnome.shell enabled-extensions "[]"; rm -rf "$XDG_CONFIG_HOME/sharppaw" # a second new user
fi
cp -r "$here/driver" "$own/driver@sharppaw.test"
shell_on
gsettings set org.gnome.shell welcome-dialog-last-shown-version 99 2>/dev/null
$sharppaw login # the first login switches it on
gnome-extensions enable driver@sharppaw.test
for _ in $(seq 120); do grep -q DONE "$SHARPPAW_RESULT" 2>/dev/null && break; sleep 0.5; done
cat "$SHARPPAW_RESULT" 2>/dev/null || echo "FAIL no result"
$sharppaw off; $sharppaw login; sleep 1
case "$(gsettings get org.gnome.shell enabled-extensions)" in
  *"$uuid"*) echo "FAIL switched off, but the next login brought it back" | tee -a "$SHARPPAW_RESULT" ;;
  *) echo "PASS switched off stays off at the next login" ;;
esac
shell_off
grep -iE "sharppaw|kitten|JS ERROR" "$TMP/shell.log" | head
grep -q DONE "$SHARPPAW_RESULT" 2>/dev/null && ! grep -q FAIL "$SHARPPAW_RESULT"
code=$?; [ $code = 0 ] || tail -40 "$TMP/shell.log"
exit $code
