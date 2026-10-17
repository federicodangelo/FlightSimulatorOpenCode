import { clamp } from './noise.ts';
import type { Plane } from './plane.ts';
import type { InputState, Ring } from './types.ts';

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
  if (!tr) return { throttleHold: 0.62, pitch: 0, roll: 0, rudder: 0 };
  const dl = Math.sqrt(nd) || 1;
  const ux = (tr.x - p.x) / dl,
    uy = (tr.y - p.y) / dl,
    uz = (tr.z - p.z) / dl;
  const lat = ux * p.R[0] + uy * p.R[1] + uz * p.R[2];
  const vert = ux * p.U[0] + uy * p.U[1] + uz * p.U[2];
  let pitch = clamp(vert * 2.2 - (p.pitch - 0.05) * 0.6, -0.9, 0.9);
  const roll = clamp(lat * 2.6 - p.roll * 1.0, -1, 1);
  const ahead = p.height(p.x + p.F[0] * 220, p.z + p.F[2] * 220);
  if (p.y - ahead < 140) pitch = Math.max(pitch, 0.5);
  return { throttleHold: 0.72, pitch, roll, rudder: 0 };
}
