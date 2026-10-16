import type { Cloud, Particle, Vec3 } from '../types.ts';
import type { World } from '../world.ts';
import type { MeshCtx } from './common.ts';

export function buildClouds(
  ctx: MeshCtx,
  world: World,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  const list: { c: Cloud; dist: number }[] = [];
  for (const c of world.clouds) {
    const dist = Math.hypot(c.x - cam[0], c.z - cam[2]);
    if (dist > 3000) continue;
    list.push({ c: c, dist: dist });
  }
  list.sort((a, b) => b.dist - a.dist);
  for (const item of list) {
    const c = item.c;
    const alpha = 0.85 * (1 - ctx.fogT(item.dist) * 0.95);
    if (alpha < 0.05) continue;
    for (const p of c.puffs) {
      const cx = c.x + p.dx,
        cy = c.y + p.dy,
        cz = c.z + p.dz;
      const half = p.r * 1.2;
      const rx = ctx.R[0] * half,
        ry = ctx.R[1] * half,
        rz = ctx.R[2] * half;
      const ux = ctx.U[0] * half,
        uy = ctx.U[1] * half,
        uz = ctx.U[2] * half;
      o = ctx.pushS(d, o, cx - rx - ux, cy - ry - uy, cz - rz - uz, 0, 0, alpha);
      o = ctx.pushS(d, o, cx + rx - ux, cy + ry - uy, cz + rz - uz, 1, 0, alpha);
      o = ctx.pushS(d, o, cx + rx + ux, cy + ry + uy, cz + rz + uz, 1, 1, alpha);
      o = ctx.pushS(d, o, cx - rx - ux, cy - ry - uy, cz - rz - uz, 0, 0, alpha);
      o = ctx.pushS(d, o, cx + rx + ux, cy + ry + uy, cz + rz + uz, 1, 1, alpha);
      o = ctx.pushS(d, o, cx - rx + ux, cy - ry + uy, cz - rz + uz, 0, 1, alpha);
    }
  }
  return o;
}

export function buildParticles(
  ctx: MeshCtx,
  parts: Particle[],
  cam: Vec3,
  d: Float32Array,
  o: number,
  kind: number,
): number {
  const list: { p: Particle; z: number }[] = [];
  for (const p of parts) {
    if (p.kind !== kind) continue;
    const zc = (p.x - cam[0]) * ctx.F[0] + (p.y - cam[1]) * ctx.F[1] + (p.z - cam[2]) * ctx.F[2];
    if (zc < 1) continue;
    list.push({ p: p, z: zc });
  }
  list.sort((a, b) => b.z - a.z);
  for (const item of list) {
    const p = item.p;
    const t = p.life / p.max;
    const half = p.r * (1.7 - 0.7 * t) * 0.6;
    const alpha = (kind === 1 ? 0.85 : 0.45) * t;
    const rx = ctx.R[0] * half,
      ry = ctx.R[1] * half,
      rz = ctx.R[2] * half;
    const ux = ctx.U[0] * half,
      uy = ctx.U[1] * half,
      uz = ctx.U[2] * half;
    o = ctx.pushS(d, o, p.x - rx - ux, p.y - ry - uy, p.z - rz - uz, 0, 0, alpha);
    o = ctx.pushS(d, o, p.x + rx - ux, p.y + ry - uy, p.z + rz - uz, 1, 0, alpha);
    o = ctx.pushS(d, o, p.x + rx + ux, p.y + ry + uy, p.z + rz + uz, 1, 1, alpha);
    o = ctx.pushS(d, o, p.x - rx - ux, p.y - ry - uy, p.z - rz - uz, 0, 0, alpha);
    o = ctx.pushS(d, o, p.x + rx + ux, p.y + ry + uy, p.z + rz + uz, 1, 1, alpha);
    o = ctx.pushS(d, o, p.x - rx + ux, p.y - ry + uy, p.z - rz + uz, 0, 1, alpha);
  }
  return o;
}
