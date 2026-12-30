#!/usr/bin/python3
"""Hides the X11 pointer until stdin closes, or nothing arrives on it for 5 seconds.

A separate process on purpose: X11 shows the pointer again as soon as the
program that hid it is gone, so even a crash or a freeze cannot leave you without one.
"""
import ctypes
import os
import select
import sys

x11 = ctypes.CDLL("libX11.so.6")
xfixes = ctypes.CDLL("libXfixes.so.3")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
x11.XDefaultRootWindow.restype = ctypes.c_ulong
x11.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
xfixes.XFixesQueryVersion.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)]
xfixes.XFixesHideCursor.argtypes = [ctypes.c_void_p, ctypes.c_ulong]

display = x11.XOpenDisplay(None)
if not display:
    sys.exit("SharpPaw: no X11 display")
major, minor = ctypes.c_int(4), ctypes.c_int(0)
if not xfixes.XFixesQueryVersion(display, major, minor) or major.value < 4:
    sys.exit("SharpPaw: this X server cannot hide the pointer")
xfixes.XFixesHideCursor(display, x11.XDefaultRootWindow(display))
x11.XSync(display, 0)
while select.select([0], [], [], 5)[0] and os.read(0, 100):
    pass
