import { dot, hash, norm, terrainHeight, treeSeed } from '../noise.ts';
import type { Plane } from '../plane.ts';
import { terrainColor, waterColor } from '../terrain.ts';
import type { Vec3 } from '../types.ts';
import type { World } from '../world.ts';
import { AMB, gridAxis, L, LOD_B0, LOD_B1, type MeshCtx, quadVisible, TS, VIEW } from './common.ts';

function shadowFactor(world: World, x: number, z: number): number {
  const cx = Math.floor(x / 512),
    cz = Math.floor(z / 512);
  let f = 1;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const list = world.shadowCells.get((cx + i) * 8192 + (cz + j));
      if (!list) continue;
      for (const idx of list) {
        const ccx = world.shadowCircles[idx * 3],
          ccz = world.shadowCircles[idx * 3 + 1],
          r = world.shadowCircles[idx * 3 + 2];
        const dx = x - ccx,
          dz = z - ccz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          const s = 0.72 + 0.28 * (Math.sqrt(d2) / r);
          if (s < f) f = s;
        }
      }
    }
  return f;
}

const MORPH = 560;

function coarseH(x: number, z: number, s: number): number {
  const x0 = Math.floor(x / s) * s,
    z0 = Math.floor(z / s) * s;
  const tx = (x - x0) / s,
    tz = (z - z0) / s;
  const h00 = terrainHeight(x0, z0),
    h10 = terrainHeight(x0 + s, z0);
  const h01 = terrainHeight(x0, z0 + s),
    h11 = terrainHeight(x0 + s, z0 + s);
  return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;
}

export function buildTerrain(
  ctx: MeshCtx,
  world: World,
  plane: Plane,
  pl: Float32Array,
  d: Float32Array,
  o: number,
  idx: Uint16Array,
  k: number,
): [number, number] {
  const xs = gridAxis(plane.x, VIEW, TS),
    zs = gridAxis(plane.z, VIEW, TS);
  const nx = xs.length,
    nz = zs.length;
  const hgt = new Float32Array(nx * nz);
  for (let a = 0; a < nx; a++)
    for (let b = 0; b < nz; b++) hgt[a * nz + b] = terrainHeight(xs[a], zs[b]);

  for (let a = 0; a < nx; a++) {
    const dx = xs[a] - plane.x;
    for (let b = 0; b < nz; b++) {
      const dz = zs[b] - plane.z;
      const dd = Math.sqrt(dx * dx + dz * dz);
      let t = 0,
        s = 0;
      if (dd > LOD_B0 - MORPH && dd < LOD_B0 + TS * 4) {
        t = (dd - (LOD_B0 - MORPH)) / MORPH;
        s = TS * 2;
      } else if (dd > LOD_B1 - MORPH && dd < LOD_B1 + TS * 4) {
        t = (dd - (LOD_B1 - MORPH)) / MORPH;
        s = TS * 4;
      }
      if (t <= 0) continue;
      if (t > 1) t = 1;
      const i = a * nz + b;
      hgt[i] += (coarseH(xs[a], zs[b], s) - hgt[i]) * t;
    }
  }

  const vbase = o / 7;
  for (let a = 0; a < nx; a++) {
    const aL = a > 0 ? a - 1 : 0,
      aR = a < nx - 1 ? a + 1 : nx - 1;
    const dx = (xs[aR] - xs[aL]) * 0.5;
    for (let b = 0; b < nz; b++) {
      const bB = b > 0 ? b - 1 : 0,
        bF = b < nz - 1 ? b + 1 : nz - 1;
      const dz = (zs[bF] - zs[bB]) * 0.5;
      const x = xs[a],
        z = zs[b];
      const h = hgt[a * nz + b];
      const n = norm([
        -(hgt[aR * nz + b] - hgt[aL * nz + b]) / dx,
        1,
        -(hgt[a * nz + bF] - hgt[a * nz + bB]) / dz,
      ]);
      const shade = AMB + (1 - AMB) * Math.max(0, dot(n, L));
      const col = terrainColor(h, shade, x, z, 1 - n[1]);
      const sh = shadowFactor(world, x, z);
      o = ctx.pushV(
        d,
        o,
        x,
        h,
        z,
        (col[0] / 255) * sh,
        (col[1] / 255) * sh,
        (col[2] / 255) * sh,
        1,
      );
    }
  }

  for (let a = 0; a < nx - 1; a++) {
    for (let b = 0; b < nz - 1; b++) {
      const x0 = xs[a],
        x1 = xs[a + 1],
        z0 = zs[b],
        z1 = zs[b + 1];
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
  world: World,
  plane: Plane,
  pl: Float32Array,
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
      const col = waterColor();
      const sh = shadowFactor(world, x, z);
      o = ctx.pushV(
        d,
        o,
        x,
        0,
        z,
        (col[0] / 255) * sh,
        (col[1] / 255) * sh,
        (col[2] / 255) * sh,
        1,
      );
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
      if (dist > 2600) continue;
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
