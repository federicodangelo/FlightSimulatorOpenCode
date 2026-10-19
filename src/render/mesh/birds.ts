import type { Plane } from '../../core/plane.ts';
import type { World } from '../../core/world.ts';
import type { MeshCtx } from './common.ts';

export function buildBirds(
  ctx: MeshCtx,
  world: World,
  plane: Plane,
  time: number,
  d: Float32Array,
  o: number,
): number {
  for (const f of world.flocks.list) {
    const dx = f.x - plane.x,
      dz = f.z - plane.z;
    if (dx * dx + dz * dz > 3000 * 3000) continue;
    const ca = Math.cos(f.a),
      sa = Math.sin(f.a);
    for (let i = 0; i < f.n; i++) {
      const rank = Math.ceil(i / 2),
        side = i % 2 === 0 ? 1 : -1;
      const bx = f.x - ca * rank * 14 - sa * side * rank * 11,
        bz = f.z - sa * rank * 14 + ca * side * rank * 11,
        by = f.y + Math.sin(time * 2 + i) * 2;
      const flap = Math.sin(time * 11 + f.ph[i]) * 2.2;
      const nx = bx + ca * 2.5,
        nz = bz + sa * 2.5;
      const lx = bx - ca * 1.5 - sa * 3.5,
        lz = bz - sa * 1.5 + ca * 3.5;
      const rx = bx - ca * 1.5 + sa * 3.5,
        rz = bz - sa * 1.5 - ca * 3.5;
      o = ctx.pushV(d, o, nx, by, nz, 0.13, 0.13, 0.16, 1);
      o = ctx.pushV(d, o, lx, by + flap, lz, 0.13, 0.13, 0.16, 1);
      o = ctx.pushV(d, o, rx, by + flap, rz, 0.13, 0.13, 0.16, 1);
    }
  }
  return o;
}
