import { fbm } from './noise.ts';
import type { InputState } from './types.ts';

export function mapKeys(keys: Record<string, boolean>, invertY: boolean): InputState {
  return {
    throttleUp: !!keys.w,
    throttleDown: !!keys.s,
    pitch: (invertY ? -1 : 1) * ((keys.arrowup ? 1 : 0) - (keys.arrowdown ? 1 : 0)),
    roll: (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0),
    rudder: (keys.d ? 1 : 0) - (keys.a ? 1 : 0),
  };
}

export function applyTurbulence(inp: InputState, time: number): void {
  inp.turbPitch = (fbm(time * 0.55 + 40, 12.3) - 0.5) * 0.8;
  inp.turbRoll = (fbm(time * 0.45 + 90, 55.1) - 0.5) * 1.5;
}
