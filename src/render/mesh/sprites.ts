import type { Cloud, Particle, Vec3 } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import type { MeshCtx } from './common.ts';

function pushCloud(ctx: MeshCtx, d: Float32Array, o: number, c: Cloud, alpha: number): number {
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
  return o;
}

export function buildClouds(
  ctx: MeshCtx,
  world: World,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  const list: { deck: Cloud; fade: number; dist: number }[] = [];
  for (const cell of world.cells.values()) {
    const deck = cell.cloudDeck;
    if (!deck || cell.cloudFade <= 0) continue;
    const dist = Math.hypot(deck.x - cam[0], deck.z - cam[2]);
    if (dist > 3000) continue;
    list.push({ deck: deck, fade: cell.cloudFade, dist: dist });
  }
  list.sort((a, b) => b.dist - a.dist);
  for (const item of list) {
    const alpha = 0.85 * item.fade * (1 - ctx.fogT(item.dist) * 0.95);
    if (alpha < 0.05) continue;
    o = pushCloud(ctx, d, o, item.deck, alpha);
  }
  return o;
}

export function buildRainDecks(
  ctx: MeshCtx,
  world: World,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  for (const cell of world.cells.values()) {
    const deck = cell.rainDeck;
    if (!deck || cell.rainFade <= 0) continue;
    const dist = Math.hypot(deck.x - cam[0], deck.z - cam[2]);
    if (dist > 3600) continue;
    const alpha = 0.8 * cell.rainFade * (1 - ctx.fogT(dist) * 0.95);
    if (alpha < 0.05) continue;
    o = pushCloud(ctx, d, o, deck, alpha);
  }
  return o;
}

export function buildStormDecks(
  ctx: MeshCtx,
  world: World,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  for (const cell of world.cells.values()) {
    const deck = cell.stormDeck;
    if (!deck || cell.stormFade <= 0) continue;
    const dist = Math.hypot(deck.x - cam[0], deck.z - cam[2]);
    if (dist > 4200) continue;
    const alpha = 0.9 * cell.stormFade * (1 - ctx.fogT(dist) * 0.95);
    if (alpha < 0.05) continue;
    o = pushCloud(ctx, d, o, deck, alpha);
  }
  return o;
}

export function buildFogs(
  ctx: MeshCtx,
  world: World,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  const list: { deck: Cloud; fade: number; dist: number }[] = [];
  for (const cell of world.cells.values()) {
    const deck = cell.fogDeck;
    if (!deck || cell.fogFade <= 0) continue;
    const dist = Math.hypot(deck.x - cam[0], deck.z - cam[2]);
    if (dist > 2600) continue;
    list.push({ deck: deck, fade: cell.fogFade, dist: dist });
  }
  list.sort((a, b) => b.dist - a.dist);
  for (const item of list) {
    const alpha = 0.5 * item.fade * (1 - ctx.fogT(item.dist) * 0.9);
    if (alpha < 0.04) continue;
    o = pushCloud(ctx, d, o, item.deck, alpha);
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
