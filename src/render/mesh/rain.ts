import { hash } from '../../core/noise.ts';
import type { Plane } from '../../core/plane.ts';
import type { World } from '../../core/world.ts';
import type { MeshCtx } from './common.ts';

export function buildRain(
  ctx: MeshCtx,
  world: World,
  plane: Plane,
  time: number,
  d: Float32Array,
  o: number,
): number {
  for (const zn of world.zones) {
    const dx = plane.x - zn.x,
      dz = plane.z - zn.z;
    if (dx * dx + dz * dz > zn.r * zn.r) continue;
    for (let i = 0; i < 150; i++) {
      const hx = hash(i, 1.7) * 2 - 1,
        hz = hash(i, 9.3) * 2 - 1,
        hh = hash(i, 4.1);
      const x = plane.x + hx * 260,
        z = plane.z + hz * 260;
      const fall = (time * (30 + hh * 16) + hh * 500) % 130;
      const y = plane.y + 70 - fall;
      const rx = ctx.R[0] * 0.4,
        rz = ctx.R[2] * 0.4;
      const len = 6 + hh * 4;
      o = ctx.pushV(d, o, x - rx, y, z - rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x + rx, y, z + rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x + rx, y + len, z + rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x - rx, y, z - rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x + rx, y + len, z + rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x - rx, y + len, z - rz, 0.75, 0.82, 0.9, 0.35);
    }
  }
  return o;
}
