import { type Airport, rwyLocal } from './airport.ts';
import type { Vec2 } from './types.ts';

export interface NavReadout {
  code: string;
  dist: number;
  bearing: number;
  radial: number;
  obs: number;
  cdi: number;
  toFrom: boolean;
  loc: number;
  gs: number;
  onIls: boolean;
}

const GS_ANGLE_DEG = 3;
const GS_TAN = Math.tan((GS_ANGLE_DEG * Math.PI) / 180);
const GS_TDZ_M = 340;
const ILS_RANGE_M = 12000;
const ILS_LAT_MAX_M = 600;
const LOC_FULL_SCALE_M = 150;
const GS_DEV_M = 80;
// A leg shorter than this is degenerate: fall back to the angular VOR math.
const LEG_MIN_M = 1e-9;

export function nearestAirport(airports: Airport[], x: number, z: number): Airport | null {
  let best: Airport | null = null;
  let bd = Infinity;
  for (const a of airports) {
    const d = Math.hypot(a.x - x, a.z - z);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

export function navReadout(
  a: Airport,
  x: number,
  y: number,
  z: number,
  obs: number,
  legFrom?: Vec2 | null,
): NavReadout {
  const dx = x - a.x;
  const dz = z - a.z;
  const dist = Math.hypot(dx, y - a.padH, dz);
  const radial = Math.atan2(dx, dz);
  const bearing = Math.atan2(-dx, -dz);
  const d = radial - obs;
  let toFrom = Math.cos(d) < 0;
  let cdi = toFrom ? Math.sin(d) : -Math.sin(d);
  // Given a leg origin, the needle becomes a linear cross-track error like a
  // GPS/RNAV CDI. The angular version above reads zero deviation anywhere on
  // the extension of the course line, so an aircraft tens of kilometres off
  // the leg still looks perfectly centered.
  if (legFrom) {
    const lx = a.x - legFrom[0];
    const lz = a.z - legFrom[1];
    const legLen = Math.hypot(lx, lz);
    if (legLen > LEG_MIN_M) {
      const ux = lx / legLen;
      const uz = lz / legLen;
      const px = x - legFrom[0];
      const pz = z - legFrom[1];
      const along = px * ux + pz * uz;
      const right = px * uz - pz * ux;
      toFrom = along < legLen;
      cdi = Math.max(-1, Math.min(1, -right / LOC_FULL_SCALE_M));
    }
  }
  const [along0, lat0] = rwyLocal(a, x, z);
  const rev = along0 > 0;
  const along = rev ? -along0 : along0;
  const lat = rev ? -lat0 : lat0;
  const before = -(along + a.len / 2);
  const onIls = before > 0 && before < ILS_RANGE_M && Math.abs(lat) < ILS_LAT_MAX_M;
  const loc = Math.max(-1, Math.min(1, lat / LOC_FULL_SCALE_M));
  const gs = Math.max(-1, Math.min(1, (y - a.padH - (before + GS_TDZ_M) * GS_TAN) / GS_DEV_M));
  return { code: a.code, dist, bearing, radial, obs, cdi, toFrom, loc, gs, onIls };
}
