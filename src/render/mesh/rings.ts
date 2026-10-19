import { cross, norm } from '../../core/noise.ts';
import type { RGBA, Vec3 } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import type { MeshCtx } from './common.ts';

export function buildRings(
  ctx: MeshCtx,
  world: World,
  cam: Vec3,
  time: number,
  d: Float32Array,
  o: number,
  glow: boolean,
): number {
  if (!world.ringsEnabled) return o;
  for (const r of world.rings) {
    const dist = Math.hypot(r.x - cam[0], r.y - cam[1], r.z - cam[2]);
    if (dist > 3400) continue;
    const rr = r.r * (1 + 0.03 * Math.sin(time * 3));
    const u: Vec3 = [r.nz, 0, -r.nx],
      v: Vec3 = [0, 1, 0];
    const ax = norm(cross(u, v));
    const flash = r.flash > 0;
    const k = r.kind;
    let col: RGBA;
    if (glow)
      col = flash
        ? [0.35, 1, 0.55, 0.2]
        : k === 1
          ? [0.3, 0.7, 1, 0.2]
          : k === 2
            ? [1, 0.3, 0.7, 0.2]
            : k === 3
              ? [1, 0.9, 0.4, 0.25]
              : [1, 0.75, 0.24, 0.2];
    else
      col = flash
        ? [0.47, 1, 0.63, 1]
        : k === 1
          ? [0.45, 0.85, 1, 1]
          : k === 2
            ? [1, 0.45, 0.8, 1]
            : k === 3
              ? [1, 0.95, 0.55, 1]
              : [1, 0.83, 0.35, 1];
    if (glow) {
      const S = 28,
        ri = rr * 0.7,
        ro = rr * 1.5;
      for (let i = 0; i < S; i++) {
        const a0 = (i / S) * Math.PI * 2,
          a1 = ((i + 1) / S) * Math.PI * 2;
        const c0 = Math.cos(a0),
          s0 = Math.sin(a0),
          c1 = Math.cos(a1),
          s1 = Math.sin(a1);
        const p0 = [r.x + (u[0] * ri + 0) * c0, r.y + ri * s0, r.z + u[2] * ri * c0];
        const p1 = [r.x + u[0] * ri * c1, r.y + ri * s1, r.z + u[2] * ri * c1];
        const q0 = [r.x + u[0] * ro * c0, r.y + ro * s0, r.z + u[2] * ro * c0];
        const q1 = [r.x + u[0] * ro * c1, r.y + ro * s1, r.z + u[2] * ro * c1];
        o = ctx.pushV(d, o, p0[0], p0[1], p0[2], col[0], col[1], col[2], col[3]);
        o = ctx.pushV(d, o, q0[0], q0[1], q0[2], col[0], col[1], col[2], col[3]);
        o = ctx.pushV(d, o, q1[0], q1[1], q1[2], col[0], col[1], col[2], col[3]);
        o = ctx.pushV(d, o, p0[0], p0[1], p0[2], col[0], col[1], col[2], col[3]);
        o = ctx.pushV(d, o, q1[0], q1[1], q1[2], col[0], col[1], col[2], col[3]);
        o = ctx.pushV(d, o, p1[0], p1[1], p1[2], col[0], col[1], col[2], col[3]);
      }
    } else {
      const S = 28,
        T = 6,
        w = r.r * 0.05;
      for (let i = 0; i < S; i++) {
        const a0 = (i / S) * Math.PI * 2,
          a1 = ((i + 1) / S) * Math.PI * 2;
        const n0: Vec3 = [u[0] * Math.cos(a0), Math.sin(a0), u[2] * Math.cos(a0)];
        const n1: Vec3 = [u[0] * Math.cos(a1), Math.sin(a1), u[2] * Math.cos(a1)];
        const c0 = [r.x + n0[0] * rr, r.y + n0[1] * rr, r.z + n0[2] * rr];
        const c1 = [r.x + n1[0] * rr, r.y + n1[1] * rr, r.z + n1[2] * rr];
        for (let t = 0; t < T; t++) {
          const b0 = (t / T) * Math.PI * 2,
            b1 = ((t + 1) / T) * Math.PI * 2;
          const dir = (n: Vec3, b: number): Vec3 => [
            n[0] * Math.cos(b) + ax[0] * Math.sin(b),
            n[1] * Math.cos(b) + ax[1] * Math.sin(b),
            n[2] * Math.cos(b) + ax[2] * Math.sin(b),
          ];
          const d00 = dir(n0, b0),
            d01 = dir(n0, b1),
            d10 = dir(n1, b0),
            d11 = dir(n1, b1);
          const v00 = [c0[0] + d00[0] * w, c0[1] + d00[1] * w, c0[2] + d00[2] * w];
          const v01 = [c0[0] + d01[0] * w, c0[1] + d01[1] * w, c0[2] + d01[2] * w];
          const v10 = [c1[0] + d10[0] * w, c1[1] + d10[1] * w, c1[2] + d10[2] * w];
          const v11 = [c1[0] + d11[0] * w, c1[1] + d11[1] * w, c1[2] + d11[2] * w];
          o = ctx.pushV(d, o, v00[0], v00[1], v00[2], col[0], col[1], col[2], col[3]);
          o = ctx.pushV(d, o, v10[0], v10[1], v10[2], col[0], col[1], col[2], col[3]);
          o = ctx.pushV(d, o, v11[0], v11[1], v11[2], col[0], col[1], col[2], col[3]);
          o = ctx.pushV(d, o, v00[0], v00[1], v00[2], col[0], col[1], col[2], col[3]);
          o = ctx.pushV(d, o, v11[0], v11[1], v11[2], col[0], col[1], col[2], col[3]);
          o = ctx.pushV(d, o, v01[0], v01[1], v01[2], col[0], col[1], col[2], col[3]);
        }
      }
    }
  }
  return o;
}
