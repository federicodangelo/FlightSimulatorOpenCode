import { dot, hash, norm, terrainHeight, treeSeed } from '../noise.ts';
import type { Plane } from '../plane.ts';
import { terrainColor, waterColor } from '../terrain.ts';
import type { Vec3 } from '../types.ts';
import { L, type MeshCtx, quadVisible, TS, VIEW } from './common.ts';

export function buildTerrain(
  ctx: MeshCtx,
  plane: Plane,
  pl: Float32Array,
  d: Float32Array,
  o: number,
  idx: Uint16Array,
  k: number,
): [number, number] {
  const ix0 = Math.floor((plane.x - VIEW) / TS),
    ix1 = Math.ceil((plane.x + VIEW) / TS);
  const iz0 = Math.floor((plane.z - VIEW) / TS),
    iz1 = Math.ceil((plane.z + VIEW) / TS);
  const nx = ix1 - ix0 + 1,
    nz = iz1 - iz0 + 1;
  const hgt = new Float32Array(nx * nz);
  for (let a = 0; a < nx; a++)
    for (let b = 0; b < nz; b++) hgt[a * nz + b] = terrainHeight((ix0 + a) * TS, (iz0 + b) * TS);

  const vbase = o / 7;
  for (let a = 0; a < nx; a++) {
    const aL = a > 0 ? a - 1 : 0,
      aR = a < nx - 1 ? a + 1 : nx - 1;
    const dx = (aR - aL) * TS;
    for (let b = 0; b < nz; b++) {
      const bB = b > 0 ? b - 1 : 0,
        bF = b < nz - 1 ? b + 1 : nz - 1;
      const dz = (bF - bB) * TS;
      const x = (ix0 + a) * TS,
        z = (iz0 + b) * TS;
      const h = hgt[a * nz + b];
      const n = norm([
        -(hgt[aR * nz + b] - hgt[aL * nz + b]) / dx,
        1,
        -(hgt[a * nz + bF] - hgt[a * nz + bB]) / dz,
      ]);
      const shade = 0.42 + 0.58 * Math.max(0, dot(n, L));
      const col = terrainColor(h, shade, x, z, 1 - n[1]);
      o = ctx.pushV(d, o, x, h, z, col[0] / 255, col[1] / 255, col[2] / 255, 1);
    }
  }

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
      if (!quadVisible(pl, x0, h00, z0, x1, h10, z0, x1, h11, z1, x0, h01, z1)) continue;
      const v00 = vbase + a * nz + b,
        v10 = vbase + (a + 1) * nz + b;
      const v11 = vbase + (a + 1) * nz + b + 1,
        v01 = vbase + a * nz + b + 1;
      idx[k++] = v00;
      idx[k++] = v10;
      idx[k++] = v11;
      idx[k++] = v00;
      idx[k++] = v11;
      idx[k++] = v01;
    }
  }
  return [o, k];
}

export function buildWater(
  ctx: MeshCtx,
  plane: Plane,
  pl: Float32Array,
  time: number,
  d: Float32Array,
  o: number,
  idx: Uint16Array,
  k: number,
): [number, number] {
  const step = 250;
  const ix0 = Math.floor((plane.x - VIEW) / step),
    ix1 = Math.ceil((plane.x + VIEW) / step);
  const iz0 = Math.floor((plane.z - VIEW) / step),
    iz1 = Math.ceil((plane.z + VIEW) / step);
  const nx = ix1 - ix0 + 1,
    nz = iz1 - iz0 + 1;
  const vbase = o / 7;
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      const x = ix * step,
        z = iz * step;
      const col = waterColor(x, z, time);
      o = ctx.pushV(d, o, x, 0, z, col[0] / 255, col[1] / 255, col[2] / 255, 1);
    }
  }
  for (let a = 0; a < nx - 1; a++) {
    for (let b = 0; b < nz - 1; b++) {
      const x0 = (ix0 + a) * step,
        x1 = x0 + step,
        z0 = (iz0 + b) * step,
        z1 = z0 + step;
      if (!quadVisible(pl, x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1)) continue;
      const v00 = vbase + a * nz + b,
        v10 = vbase + (a + 1) * nz + b;
      const v11 = vbase + (a + 1) * nz + b + 1,
        v01 = vbase + a * nz + b + 1;
      idx[k++] = v00;
      idx[k++] = v10;
      idx[k++] = v11;
      idx[k++] = v00;
      idx[k++] = v11;
      idx[k++] = v01;
    }
  }
  return [o, k];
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
      const g = (0.55 + hash(ix + 61, iz + 37) * 0.35) / 255;
      const rx = ctx.R[0] * hw,
        ry = ctx.R[1] * hw,
        rz = ctx.R[2] * hw;
      o = ctx.pushV(d, o, x, th + h, z, 40 * g, 96 * g, 46 * g, 1);
      o = ctx.pushV(d, o, x + rx, th + ry, z + rz, 40 * g, 96 * g, 46 * g, 1);
      o = ctx.pushV(d, o, x - rx, th - ry, z - rz, 40 * g, 96 * g, 46 * g, 1);
    }
  }
  return o;
}
