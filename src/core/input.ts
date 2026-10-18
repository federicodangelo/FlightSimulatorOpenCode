import { DEFAULT_KEYMAP, type KeyAction, type KeyMap } from './keymap.ts';
import { clamp, fbm } from './noise.ts';
import type { InputState } from './types.ts';

export function mapKeys(
  keys: Record<string, boolean>,
  invertY: boolean,
  map: KeyMap = DEFAULT_KEYMAP,
): InputState {
  const shift = !!keys.shift;
  const has = (a: KeyAction): boolean => map[a].some((k) => !!keys[k]);
  const up = has('pitchUp');
  const down = has('pitchDown');
  return {
    throttleUp: has('throttleUp'),
    throttleDown: has('throttleDown'),
    pitch: shift ? 0 : (invertY ? -1 : 1) * ((up ? 1 : 0) - (down ? 1 : 0)),
    roll: (has('rollRight') ? 1 : 0) - (has('rollLeft') ? 1 : 0),
    rudder: (has('rudderRight') ? 1 : 0) - (has('rudderLeft') ? 1 : 0),
    trimUp: (shift && up) || has('trimUp'),
    trimDown: (shift && down) || has('trimDown'),
    brake: has('brake'),
  };
}

export function deadzone(v: number, dz = 0.12): number {
  if (v > dz) return (v - dz) / (1 - dz);
  if (v < -dz) return (v + dz) / (1 - dz);
  return 0;
}

export function mapGamepad(axes: number[], buttons: number[], invertY: boolean): InputState {
  return {
    throttleUp: (buttons[7] ?? 0) > 0.15,
    throttleDown: (buttons[6] ?? 0) > 0.15,
    pitch: (invertY ? 1 : -1) * deadzone(axes[1] ?? 0),
    roll: deadzone(axes[0] ?? 0),
    rudder: deadzone(axes[2] ?? 0),
    trimUp: (buttons[5] ?? 0) > 0.5,
    trimDown: (buttons[4] ?? 0) > 0.5,
    brake: (buttons[3] ?? 0) > 0.5,
  };
}

export function mapTouch(
  stickX: number,
  stickY: number,
  throttle: number | null,
  invertY: boolean,
): InputState {
  const inp: InputState = {
    pitch: (invertY ? 1 : -1) * deadzone(clamp(stickY, -1, 1)),
    roll: deadzone(clamp(stickX, -1, 1)),
  };
  if (throttle != null) inp.throttleHold = clamp(throttle, 0, 1);
  return inp;
}

export function applyTurbulence(inp: InputState, time: number): void {
  inp.turbPitch = (fbm(time * 0.55 + 40, 12.3) - 0.5) * 0.8;
  inp.turbRoll = (fbm(time * 0.45 + 90, 55.1) - 0.5) * 1.5;
}
