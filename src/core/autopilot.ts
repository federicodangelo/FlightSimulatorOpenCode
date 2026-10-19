import { clamp } from './noise.ts';
import type { Plane } from './plane.ts';
import type { InputState, Ring } from './types.ts';

const IDLE_THROTTLE = 0.62;
const CRUISE_THROTTLE = 0.72;
const PITCH_PURSUIT_GAIN = 2.2;
const PITCH_LEVEL_GAIN = 0.6;
const PITCH_LEVEL_TRIM = 0.05;
const PITCH_LIMIT = 0.9;
const ROLL_PURSUIT_GAIN = 2.6;
const ROLL_LEVEL_GAIN = 1.0;
const TERRAIN_LOOKAHEAD_M = 220;
const TERRAIN_CLEAR_M = 140;
const CLIMB_PITCH = 0.5;

export function demoInput(plane: Plane, rings: Ring[]): InputState {
  const p = plane;
  let tr: Ring | null = null;
  let nd = Infinity;
  for (const r of rings) {
    const d = (r.x - p.x) ** 2 + (r.y - p.y) ** 2 + (r.z - p.z) ** 2;
    if (d < nd) {
      nd = d;
      tr = r;
    }
  }
  if (!tr) return { throttleHold: IDLE_THROTTLE, pitch: 0, roll: 0, rudder: 0 };
  const dl = Math.sqrt(nd) || 1;
  const ux = (tr.x - p.x) / dl,
    uy = (tr.y - p.y) / dl,
    uz = (tr.z - p.z) / dl;
  const lat = ux * p.R[0] + uy * p.R[1] + uz * p.R[2];
  const vert = ux * p.U[0] + uy * p.U[1] + uz * p.U[2];
  let pitch = clamp(
    vert * PITCH_PURSUIT_GAIN - (p.pitch - PITCH_LEVEL_TRIM) * PITCH_LEVEL_GAIN,
    -PITCH_LIMIT,
    PITCH_LIMIT,
  );
  const roll = clamp(lat * ROLL_PURSUIT_GAIN - p.roll * ROLL_LEVEL_GAIN, -1, 1);
  const ahead = p.height(p.x + p.F[0] * TERRAIN_LOOKAHEAD_M, p.z + p.F[2] * TERRAIN_LOOKAHEAD_M);
  if (p.y - ahead < TERRAIN_CLEAR_M) pitch = Math.max(pitch, CLIMB_PITCH);
  return { throttleHold: CRUISE_THROTTLE, pitch, roll, rudder: 0 };
}
