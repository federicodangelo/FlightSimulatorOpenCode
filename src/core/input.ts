import { DEFAULT_KEYMAP, type KeyAction, type KeyMap } from './keymap.ts';
import { clamp, fbm } from './noise.ts';
import type { InputState } from './types.ts';

const TRIGGER_PRESSED = 0.15;
const BUTTON_PRESSED = 0.5;
const TURB_PITCH_FREQ = 0.55;
const TURB_ROLL_FREQ = 0.45;
const TURB_PITCH_AMP = 0.8;
const TURB_ROLL_AMP = 1.5;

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

export function deadzone(v: number, dz = DEFAULT_DEADZONE): number {
  if (v > dz) return (v - dz) / (1 - dz);
  if (v < -dz) return (v + dz) / (1 - dz);
  return 0;
}

export function mapGamepad(axes: number[], buttons: number[], invertY: boolean): InputState {
  return {
    throttleUp: (buttons[7] ?? 0) > TRIGGER_PRESSED,
    throttleDown: (buttons[6] ?? 0) > TRIGGER_PRESSED,
    pitch: (invertY ? 1 : -1) * deadzone(axes[1] ?? 0),
    roll: deadzone(axes[0] ?? 0),
    rudder: deadzone(axes[2] ?? 0),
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
  inp.turbPitch = (fbm(time * TURB_PITCH_FREQ + 40, 12.3) - 0.5) * TURB_PITCH_AMP;
  inp.turbRoll = (fbm(time * TURB_ROLL_FREQ + 90, 55.1) - 0.5) * TURB_ROLL_AMP;
}
