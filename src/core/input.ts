import { fbm } from './noise.ts';
import type { InputState } from './types.ts';

export function mapKeys(keys: Record<string, boolean>, invertY: boolean): InputState {
  const shift = !!keys.shift;
  const up = !!keys.arrowup;
  const down = !!keys.arrowdown;
  return {
    throttleUp: !!keys.w,
    throttleDown: !!keys.s,
    pitch: shift ? 0 : (invertY ? -1 : 1) * ((up ? 1 : 0) - (down ? 1 : 0)),
    roll: (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0),
    rudder: (keys.d ? 1 : 0) - (keys.a ? 1 : 0),
    trimUp: shift && up,
    trimDown: shift && down,
    brake: !!keys.b,
  };
}

export function applyTurbulence(inp: InputState, time: number): void {
  inp.turbPitch = (fbm(time * 0.55 + 40, 12.3) - 0.5) * 0.8;
  inp.turbRoll = (fbm(time * 0.45 + 90, 55.1) - 0.5) * 1.5;
}
