import { DEFAULT_KEYMAP, type KeyAction, type KeyMap } from './keymap.ts';
import { clamp } from './noise.ts';
import type { InputState } from './types.ts';

const TRIGGER_PRESSED = 0.15;
const BUTTON_PRESSED = 0.5;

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

export const DEFAULT_DEADZONE = 0.12;
export const DEFAULT_EXPO = 0.45;

export function deadzone(v: number, dz = DEFAULT_DEADZONE): number {
  if (v > dz) return (v - dz) / (1 - dz);
  if (v < -dz) return (v + dz) / (1 - dz);
  return 0;
}

export function expo(v: number, e = DEFAULT_EXPO): number {
  return v * (1 - e + e * v * v);
}

export function shape(v: number, dz = DEFAULT_DEADZONE, e = DEFAULT_EXPO): number {
  return expo(deadzone(v, dz), e);
}

export const KEY_RAMP_UP_S = 2.2;
export const KEY_RETURN_S = 5;

export class KeyAxisRamp {
  public value = 0;

  public sample(target: number, dt: number): number {
    const driving = target !== 0 && Math.abs(target) > Math.abs(this.value);
    const rate = driving ? KEY_RAMP_UP_S : KEY_RETURN_S;
    const d = target - this.value;
    this.value += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    return this.value;
  }

  public reset(): void {
    this.value = 0;
  }
}

export function mapGamepad(axes: number[], buttons: number[], invertY: boolean): InputState {
  return {
    throttleUp: (buttons[7] ?? 0) > TRIGGER_PRESSED,
    throttleDown: (buttons[6] ?? 0) > TRIGGER_PRESSED,
    pitch: (invertY ? 1 : -1) * shape(axes[1] ?? 0),
    roll: shape(axes[0] ?? 0),
    rudder: shape(axes[2] ?? 0),
    trimUp: (buttons[5] ?? 0) > BUTTON_PRESSED,
    trimDown: (buttons[4] ?? 0) > BUTTON_PRESSED,
    brake: (buttons[3] ?? 0) > BUTTON_PRESSED,
  };
}

export type GamepadType = 'xbox' | 'ps' | 'generic';

export function gamepadType(id: string): GamepadType {
  const s = id.toLowerCase();
  const hex = s.match(/0x?([0-9a-f]{4})\D+0x?([0-9a-f]{4})/);
  if (hex) {
    const v = parseInt(hex[1], 16);
    if (v === 0x045e) return 'xbox';
    if (v === 0x054c || v === 0x09b2) return 'ps';
  }
  if (s.includes('054c') || s.includes('09b2')) return 'ps';
  if (s.includes('045e')) return 'xbox';
  if (/xbox|360|xinput/.test(s)) return 'xbox';
  if (/playstation|dualsense|dualshock|dual shock|sixaxis|shock4|wireless controller/.test(s))
    return 'ps';
  return 'generic';
}

export interface GamepadLabels {
  lt: string;
  rt: string;
  lb: string;
  rb: string;
  a: string;
  b: string;
  x: string;
  y: string;
  back: string;
  start: string;
}

export const GP_LABELS: Record<GamepadType, GamepadLabels> = {
  xbox: {
    lt: 'LT',
    rt: 'RT',
    lb: 'LB',
    rb: 'RB',
    a: 'A',
    b: 'B',
    x: 'X',
    y: 'Y',
    back: 'Back',
    start: 'Start',
  },
  ps: {
    lt: 'L2',
    rt: 'R2',
    lb: 'L1',
    rb: 'R1',
    a: '\u2715',
    b: '\u25cb',
    x: '\u25a1',
    y: '\u25b3',
    back: 'Create',
    start: 'Options',
  },
  generic: {
    lt: 'LT',
    rt: 'RT',
    lb: 'LB',
    rb: 'RB',
    a: 'A',
    b: 'B',
    x: 'X',
    y: 'Y',
    back: 'Back',
    start: 'Start',
  },
};

export function normalizeButtons(raw: number[], mapping: string, type: GamepadType): number[] {
  if (mapping === 'standard') return raw;
  if (type === 'xbox' || type === 'ps') return raw.slice(1);
  return raw;
}

export type TouchZone = 'stick' | 'throttle';

// Which control an unclaimed touch owns: the left half of the screen is the
// virtual stick, the right half is the throttle. A finger in a half whose
// control is already taken owns nothing, so a stray second finger on the
// stick side can no longer snap the throttle to its own height.
export function touchZone(
  x: number,
  w: number,
  stickTaken: boolean,
  throttleTaken: boolean,
): TouchZone | null {
  if (x < w / 2) return stickTaken ? null : 'stick';
  return throttleTaken ? null : 'throttle';
}

export function mapTouch(
  stickX: number,
  stickY: number,
  throttle: number | null,
  invertY: boolean,
): InputState {
  const inp: InputState = {
    pitch: (invertY ? 1 : -1) * shape(clamp(stickY, -1, 1)),
    roll: shape(clamp(stickX, -1, 1)),
  };
  if (throttle != null) inp.throttleHold = clamp(throttle, 0, 1);
  return inp;
}
