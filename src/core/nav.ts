import { type Airport, rwyLocal } from './airport.ts';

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

const GS_TAN = Math.tan((3 * Math.PI) / 180);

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

export function navReadout(a: Airport, x: number, y: number, z: number, obs: number): NavReadout {
  const dx = x - a.x;
  const dz = z - a.z;
  const dist = Math.hypot(dx, y - a.padH, dz);
  const radial = Math.atan2(dx, dz);
  const bearing = Math.atan2(-dx, -dz);
  const d = radial - obs;
  const toFrom = Math.cos(d) < 0;
  const cdi = toFrom ? Math.sin(d) : -Math.sin(d);
  const [along, lat] = rwyLocal(a, x, z);
  const before = -(along + a.len / 2);
  const onIls = before > 0 && before < 12000 && Math.abs(lat) < 600;
  const loc = Math.max(-1, Math.min(1, lat / 150));
  const gs = Math.max(-1, Math.min(1, (y - a.padH - before * GS_TAN) / 80));
  return { code: a.code, dist, bearing, radial, obs, cdi, toFrom, loc, gs, onIls };
}
