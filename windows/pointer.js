// Talks to Windows itself: swaps every pointer shape for the laser dot, puts
// the user's own pointers back, and reads the mouse buttons.
// The dot is the real pointer, so it has no lag and shows above every menu.

import { fileURLToPath } from 'node:url';
import koffi from 'koffi';

const user32 = koffi.load('user32.dll');
const LoadCursorFromFileW = user32.func('void *LoadCursorFromFileW(str16 path)');
const SetSystemCursor = user32.func('bool SetSystemCursor(void *cursor, uint32_t id)');
const SystemParametersInfoW = user32.func('bool SystemParametersInfoW(uint32_t action, uint32_t a, void *b, uint32_t flags)');
const GetAsyncKeyState = user32.func('int16_t GetAsyncKeyState(int key)');
const GetSystemMetrics = user32.func('int GetSystemMetrics(int index)');

const DOT = fileURLToPath(new URL('../assets/laser.cur', import.meta.url));
// arrow, text, busy, cross, up, five resize arrows, blocked, hand, starting, help
const SHAPES = [32512, 32513, 32514, 32515, 32516, 32642, 32643, 32644, 32645, 32646, 32648, 32649, 32650, 32651];
const SPI_SETCURSORS = 0x57;
const SM_SWAPBUTTON = 23;

export function showDot() {
  for (const id of SHAPES) {
    const dot = LoadCursorFromFileW(DOT); // Windows takes over each copy, so load one per shape
    if (!dot || !SetSystemCursor(dot, id)) throw new Error('Windows did not accept the laser pointer.');
  }
}

/** Loads the pointers chosen in Windows settings again. */
export const restore = () => SystemParametersInfoW(SPI_SETCURSORS, 0, null, 0);

/** Which buttons are down now. Left and right follow the left-handed setting. */
export function buttons() {
  const down = (key) => (GetAsyncKeyState(key) & 0x8000) !== 0;
  const one = down(1), two = down(2), swapped = GetSystemMetrics(SM_SWAPBUTTON) !== 0;
  return { left: swapped ? two : one, right: swapped ? one : two, middle: down(4) };
}
