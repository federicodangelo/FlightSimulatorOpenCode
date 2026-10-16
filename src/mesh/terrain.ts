import { dot, hash, norm, terrainHeight, treeSeed } from '../noise.ts';
import type { Plane } from '../plane.ts';
import { terrainColor, waterColor } from '../terrain.ts';
import type { Vec3 } from '../types.ts';
import type { World } from '../world.ts';
import { AMB, L, type MeshCtx, quadVisible, TS, VIEW } from './common.ts';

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

const CHUNK = 560;
const LEVELS: [number, number][] = [
  [2, TS],
  [5, TS * 2],
  [10, TS * 4],
  [11, TS * 8],
];

function levelOf(dc: number): number {
  for (let i = 0; i < LEVELS.length; i++) if (dc <= LEVELS[i][0]) return i;
  return -1;
}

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
  const pcx = Math.round(plane.x / CHUNK),
    pcz = Math.round(plane.z / CHUNK);
  const maxC = LEVELS[LEVELS.length - 1][0];
  for (let ca = pcx - maxC; ca <= pcx + maxC; ca++) {
    for (let cb = pcz - maxC; cb <= pcz + maxC; cb++) {
      const dc = Math.max(Math.abs(ca - pcx), Math.abs(cb - pcz));
      const lv = levelOf(dc);
      if (lv < 0) continue;
      const s = LEVELS[lv][1];
      const x0 = ca * CHUNK,
        z0 = cb * CHUNK;
      const n = CHUNK / s + 1;
      const hh = new Float32Array(n * n);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) hh[i * n + j] = terrainHeight(x0 + i * s, z0 + j * s);

      const vbase = o / 7;
      for (let i = 0; i < n; i++) {
        const iL = i > 0 ? i - 1 : 0,
          iR = i < n - 1 ? i + 1 : n - 1;
        const dx = (iR - iL) * 0.5 * s;
        const x = x0 + i * s;
        for (let j = 0; j < n; j++) {
          const jB = j > 0 ? j - 1 : 0,
            jF = j < n - 1 ? j + 1 : n - 1;
          const dz = (jF - jB) * 0.5 * s;
          const z = z0 + j * s;
          const h = hh[i * n + j];
          const nrm = norm([
            -(hh[iR * n + j] - hh[iL * n + j]) / dx,
            1,
            -(hh[i * n + jF] - hh[i * n + jB]) / dz,
          ]);
          const shade = AMB + (1 - AMB) * Math.max(0, dot(nrm, L));
          const col = terrainColor(h, shade, x, z, 1 - nrm[1]);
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

      for (let i = 0; i < n - 1; i++) {
        for (let j = 0; j < n - 1; j++) {
          const ax = x0 + i * s,
            bx = x0 + (i + 1) * s;
          const az = z0 + j * s,
            bz = z0 + (j + 1) * s;
          if (
            !quadVisible(
              pl,
              ax,
              hh[i * n + j],
              az,
              bx,
              hh[(i + 1) * n + j],
              az,
              bx,
              hh[(i + 1) * n + j + 1],
              bz,
              ax,
              hh[i * n + j + 1],
              bz,
            )
          )
            continue;
          const v00 = vbase + i * n + j,
            v10 = vbase + (i + 1) * n + j;
          const v11 = vbase + (i + 1) * n + j + 1,
            v01 = vbase + i * n + j + 1;
          idx[k++] = v00;
          idx[k++] = v10;
          idx[k++] = v11;
          idx[k++] = v00;
          idx[k++] = v11;
          idx[k++] = v01;
        }
      }

      const dirs = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [da, db] of dirs) {
        const nl = levelOf(Math.max(Math.abs(ca + da - pcx), Math.abs(cb + db - pcz)));
        if (nl <= lv) continue;
        const sN = LEVELS[nl][1];
        let pT = -1,
          pB = -1;
        for (let t = 0; t < n; t++) {
          const i = da < 0 ? 0 : da > 0 ? n - 1 : t;
          const j = db < 0 ? 0 : db > 0 ? n - 1 : t;
          const x = x0 + i * s,
            z = z0 + j * s;
          const h = hh[i * n + j];
          const bot = Math.min(h, coarseH(x, z, sN)) - 40;
          const col = terrainColor(h, AMB + (1 - AMB) * 0.5, x, z, 1);
          const cr = (col[0] / 255) * 0.85,
            cg = (col[1] / 255) * 0.85,
            cb2 = (col[2] / 255) * 0.85;
          const ti = o / 7;
          o = ctx.pushV(d, o, x, h, z, cr, cg, cb2, 1);
          const bi = o / 7;
          o = ctx.pushV(d, o, x, bot, z, cr, cg, cb2, 1);
          if (pT >= 0) {
            idx[k++] = pT;
            idx[k++] = ti;
            idx[k++] = bi;
            idx[k++] = pT;
            idx[k++] = bi;
            idx[k++] = pB;
          }
          pT = ti;
          pB = bi;
        }
      }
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
