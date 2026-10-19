import { dot } from '../../core/noise.ts';
import type { Vec3 } from '../../core/types.ts';
import type { Shard } from '../debris.ts';
import type { MeshCtx } from './common.ts';

const SHRINK_S = 1.2;

export function buildDebris(ctx: MeshCtx, list: Shard[], d: Float32Array, o: number): number {
  for (const s of list) {
    const shrink = s.life < SHRINK_S ? Math.max(0.02, s.life / SHRINK_S) : 1;
    const len = s.len * shrink;
    const wid = s.wid * shrink;
    const cy = Math.cos(s.yaw),
      sy = Math.sin(s.yaw);
    const cp = Math.cos(s.pitch),
      sp = Math.sin(s.pitch);
    const cr = Math.cos(s.roll),
      sr = Math.sin(s.roll);
    const A: Vec3 = [cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr];
    const B: Vec3 = [-cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr];
    const C: Vec3 = [-sy * cp, sp, cy * cp];
    o = quad(ctx, s, A, B, C, len, wid, d, o);
    o = quad(ctx, s, A, C, B, len, wid, d, o);
  }
  return o;
}

function quad(
  ctx: MeshCtx,
  s: Shard,
  e1: Vec3,
  e2: Vec3,
  n: Vec3,
  l1: number,
  l2: number,
  d: Float32Array,
  o: number,
): number {
  const sh = 0.5 + 0.5 * Math.abs(dot(n, ctx.env.L));
  const r = (s.col[0] * sh) / 255;
  const g = (s.col[1] * sh) / 255;
  const b = (s.col[2] * sh) / 255;
  const cx = s.x,
    cy = s.y,
    cz = s.z;
  const p = (a: number, b2: number): Vec3 => [
    cx + e1[0] * a * l1 + e2[0] * b2 * l2,
    cy + e1[1] * a * l1 + e2[1] * b2 * l2,
    cz + e1[2] * a * l1 + e2[2] * b2 * l2,
  ];
  const c00 = p(-1, -1);
  const c10 = p(1, -1);
  const c11 = p(1, 1);
  const c01 = p(-1, 1);
  for (const q of [c00, c10, c11, c00, c11, c01]) o = ctx.pushV(d, o, q[0], q[1], q[2], r, g, b, 1);
  return o;
}
