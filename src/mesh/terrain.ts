import { cross, dot, hash, norm, terrainHeight, treeSeed } from '../noise.ts';
import type { Plane } from '../plane.ts';
import { terrainColor, waterColor } from '../terrain.ts';
import type { Vec3 } from '../types.ts';
import { L, type MeshCtx, TS, VIEW } from './common.ts';

export function buildTerrain(
  ctx: MeshCtx,
  plane: Plane,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  const ix0 = Math.floor((plane.x - VIEW) / TS),
    ix1 = Math.ceil((plane.x + VIEW) / TS);
  const iz0 = Math.floor((plane.z - VIEW) / TS),
    iz1 = Math.ceil((plane.z + VIEW) / TS);
  const nx = ix1 - ix0 + 2,
    nz = iz1 - iz0 + 2;
  const hgt = new Float32Array(nx * nz);
  for (let a = 0; a < nx; a++)
    for (let b = 0; b < nz; b++) hgt[a * nz + b] = terrainHeight((ix0 + a) * TS, (iz0 + b) * TS);

  for (let a = 0; a < nx - 1; a++) {
    for (let b = 0; b < nz - 1; b++) {
      const x0 = (ix0 + a) * TS,
        x1 = x0 + TS,
        z0 = (iz0 + b) * TS,
        z1 = z0 + TS;
      const h00 = hgt[a * nz + b],
        h10 = hgt[(a + 1) * nz + b];
      const h11 = hgt[(a + 1) * nz + b + 1],
        h01 = hgt[a * nz + b + 1];
      const n = norm(cross([TS, h10 - h00, 0], [0, h01 - h00, TS]));
      if (n[1] < 0) n[1] = -n[1];
      const shade = 0.42 + 0.58 * Math.max(0, dot(n, L));
      const slope = 1 - n[1];
      const cols: Vec3[] = [
        terrainColor(h00, shade, x0, z0, slope),
        terrainColor(h10, shade, x1, z0, slope),
        terrainColor(h11, shade, x1, z1, slope),
        terrainColor(h01, shade, x0, z1, slope),
      ];
      const P: Vec3[] = [
        [x0, h00, z0],
        [x1, h10, z0],
        [x1, h11, z1],
        [x0, h01, z1],
      ];
      const C: Vec3[] = [];
      for (let i = 0; i < 4; i++) {
        const dist = Math.hypot(P[i][0] - cam[0], P[i][1] - cam[1], P[i][2] - cam[2]);
        const fc = ctx.fogCol(cols[i], dist);
        C.push([fc[0] / 255, fc[1] / 255, fc[2] / 255]);
      }
      o = ctx.pushV(d, o, P[0][0], P[0][1], P[0][2], C[0][0], C[0][1], C[0][2], 1);
      o = ctx.pushV(d, o, P[1][0], P[1][1], P[1][2], C[1][0], C[1][1], C[1][2], 1);
      o = ctx.pushV(d, o, P[2][0], P[2][1], P[2][2], C[2][0], C[2][1], C[2][2], 1);
      o = ctx.pushV(d, o, P[0][0], P[0][1], P[0][2], C[0][0], C[0][1], C[0][2], 1);
      o = ctx.pushV(d, o, P[2][0], P[2][1], P[2][2], C[2][0], C[2][1], C[2][2], 1);
      o = ctx.pushV(d, o, P[3][0], P[3][1], P[3][2], C[3][0], C[3][1], C[3][2], 1);
    }
  }
  return o;
}

export function buildWater(
  ctx: MeshCtx,
  plane: Plane,
  cam: Vec3,
  time: number,
  d: Float32Array,
  o: number,
): number {
  const step = 250;
  const ix0 = Math.floor((plane.x - VIEW) / step),
    ix1 = Math.ceil((plane.x + VIEW) / step);
  const iz0 = Math.floor((plane.z - VIEW) / step),
    iz1 = Math.ceil((plane.z + VIEW) / step);
  for (let ix = ix0; ix < ix1; ix++) {
    for (let iz = iz0; iz < iz1; iz++) {
      const x0 = ix * step,
        x1 = x0 + step,
        z0 = iz * step,
        z1 = z0 + step;
      const P: Vec3[] = [
        [x0, 0, z0],
        [x1, 0, z0],
        [x1, 0, z1],
        [x0, 0, z1],
      ];
      const C: Vec3[] = [];
      for (let i = 0; i < 4; i++) {
        const col = waterColor(P[i][0], P[i][2], time);
        const dist = Math.hypot(P[i][0] - cam[0], P[i][1] - cam[1], P[i][2] - cam[2]);
        const fc = ctx.fogCol(col, dist);
        C.push([fc[0] / 255, fc[1] / 255, fc[2] / 255]);
      }
      o = ctx.pushV(d, o, P[0][0], P[0][1], P[0][2], C[0][0], C[0][1], C[0][2], 1);
      o = ctx.pushV(d, o, P[1][0], P[1][1], P[1][2], C[1][0], C[1][1], C[1][2], 1);
      o = ctx.pushV(d, o, P[2][0], P[2][1], P[2][2], C[2][0], C[2][1], C[2][2], 1);
      o = ctx.pushV(d, o, P[0][0], P[0][1], P[0][2], C[0][0], C[0][1], C[0][2], 1);
      o = ctx.pushV(d, o, P[2][0], P[2][1], P[2][2], C[2][0], C[2][1], C[2][2], 1);
      o = ctx.pushV(d, o, P[3][0], P[3][1], P[3][2], C[3][0], C[3][1], C[3][2], 1);
    }
  }
  return o;
}

export function buildTrees(ctx: MeshCtx, plane: Plane, cam: Vec3, d: Float32Array, o: number) {
  const [tsx, tsz] = treeSeed();
  const ix0 = Math.floor((plane.x - VIEW) / TS),
    ix1 = Math.ceil((plane.x + VIEW) / TS);
  const iz0 = Math.floor((plane.z - VIEW) / TS),
    iz1 = Math.ceil((plane.z + VIEW) / TS);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      if (hash(ix * 3 + 11 + tsx, iz * 7 + 5 + tsz) > 0.14) continue;
      const x = (ix + hash(ix + 17 + tsx, iz + 3 + tsz)) * TS;
      const z = (iz + hash(ix + 29 + tsx, iz + 23 + tsz)) * TS;
      const th = terrainHeight(x, z);
      if (th < 10 || th > 430) continue;
      const dist = Math.hypot(x - cam[0], z - cam[2]);
      if (dist > VIEW) continue;
      const h = 16 + hash(ix + 41, iz + 13) * 18;
      const hw = h * 0.28;
      const g = 0.55 + hash(ix + 61, iz + 37) * 0.35;
      const fc = ctx.fogCol([40 * g, 96 * g, 46 * g], dist);
      const r = fc[0] / 255,
        gg = fc[1] / 255,
        bb = fc[2] / 255;
      const rx = ctx.R[0] * hw,
        ry = ctx.R[1] * hw,
        rz = ctx.R[2] * hw;
      o = ctx.pushV(d, o, x, th + h, z, r, gg, bb, 1);
      o = ctx.pushV(d, o, x + rx, th + ry, z + rz, r, gg, bb, 1);
      o = ctx.pushV(d, o, x - rx, th - ry, z - rz, r, gg, bb, 1);
    }
  }
  return o;
}
