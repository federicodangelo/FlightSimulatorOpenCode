import type { Ring } from './types.ts';

export const RING_PTS = [1, 2, 3, 5];

export function crossesRing(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  r: Ring,
): boolean {
  const d1 = (cx - r.x) * r.nx + (cz - r.z) * r.nz;
  const d0 = (px - r.x) * r.nx + (pz - r.z) * r.nz;
  if (d0 * d1 >= 0 && !(d0 === 0 && d1 === 0)) return false;
  const t = d0 === 0 ? 0 : d0 / (d0 - d1);
  const ix = px + (cx - px) * t,
    iy = py + (cy - py) * t,
    iz = pz + (cz - pz) * t;
  const dx = ix - r.x,
    dy = iy - r.y,
    dz = iz - r.z;
  const dd = dx * r.nx + dz * r.nz;
  return Math.hypot(dx - dd * r.nx, dy, dz - dd * r.nz) < r.r;
}
