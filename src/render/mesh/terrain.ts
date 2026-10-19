import { nearAirport } from '../../core/airport.ts';
import { hash } from '../../core/noise.ts';
import type { Plane } from '../../core/plane.ts';
import type { TerrainField } from '../../core/terrain.ts';
import type { Vec3 } from '../../core/types.ts';
import { CHUNK_CELLS, type MeshCtx, TS, VIEW } from './common.ts';

export const TREE_R = 2600;

// Crossing yaw of the two quads per tree (45/135 deg); CULL_FACE is never
// enabled so each quad reads from both sides.
const CROSS_DIRS: [number, number][] = [
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
];

export interface BakedTrees {
  verts: Float32Array; // stride 7 (pos + rgba), non-indexed triangles, 12 verts/tree
  nTrees: number;
}

// Pure (no WebGL): bakes all trees of the chunk whose lattice corner is
// (x0, z0) into one static vertex array. Cell ownership is deterministic:
// the chunk covers TS-cells [x0/TS, x0/TS + CHUNK_CELLS), and each cell's
// jittered tree stays inside the cell, so no tree bakes into two chunks.
// Placement gates (hash > 0.14), jitter, height band [10,430], airport
// clearance and size/color rules match the old per-frame pass exactly; only
// the distance cap moved to draw time (TREE_R * drawDistMult).
export function bakeTrees(x0: number, z0: number, terrain: TerrainField): BakedTrees {
  const ts = terrain.treeSeed();
  const d = new Float32Array(CHUNK_CELLS * CHUNK_CELLS * 12 * 7);
  const ix0 = Math.round(x0 / TS);
  const iz0 = Math.round(z0 / TS);
  let o = 0;
  let nTrees = 0;
  const push = (x: number, y: number, z: number, cr: number, cg: number, cb: number): void => {
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = cr;
    d[o + 4] = cg;
    d[o + 5] = cb;
    d[o + 6] = 1;
    o += 7;
  };
  for (let ix = ix0; ix < ix0 + CHUNK_CELLS; ix++) {
    for (let iz = iz0; iz < iz0 + CHUNK_CELLS; iz++) {
      if (hash(ix * 3 + 11, iz * 7 + 5, ts) > 0.14) continue;
      const x = (ix + hash(ix + 17, iz + 3, ts)) * TS;
      const z = (iz + hash(ix + 29, iz + 23, ts)) * TS;
      if (nearAirport(terrain.airports, x, z, 40)) continue;
      const th = terrain.height(x, z);
      if (th < 10 || th > 430) continue;
      const h = 16 + hash(ix + 41, iz + 13) * 18;
      const hw = h * 0.28;
      const g = (0.55 + hash(ix + 61, iz + 37) * 0.35) / 255;
      const cr = 40 * g;
      const cg = 96 * g;
      const cb = 46 * g;
      nTrees++;
      for (const [ax, az] of CROSS_DIRS) {
        const dx = ax * hw;
        const dz = az * hw;
        const xA = x - dx;
        const xB = x + dx;
        const zA = z - dz;
        const zB = z + dz;
        push(xA, th, zA, cr, cg, cb);
        push(xB, th, zB, cr, cg, cb);
        push(xB, th + h, zB, cr, cg, cb);
        push(xA, th, zA, cr, cg, cb);
        push(xB, th + h, zB, cr, cg, cb);
        push(xA, th + h, zA, cr, cg, cb);
      }
    }
  }
  return { verts: d.slice(0, o), nTrees };
}

export function buildTrees(
  ctx: MeshCtx,
  plane: Plane,
  cam: Vec3,
  terrain: TerrainField,
  d: Float32Array,
  o: number,
) {
  const ts = terrain.treeSeed();
  const ix0 = Math.floor((plane.x - VIEW) / TS),
    ix1 = Math.ceil((plane.x + VIEW) / TS);
  const iz0 = Math.floor((plane.z - VIEW) / TS),
    iz1 = Math.ceil((plane.z + VIEW) / TS);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      if (hash(ix * 3 + 11, iz * 7 + 5, ts) > 0.14) continue;
      const x = (ix + hash(ix + 17, iz + 3, ts)) * TS;
      const z = (iz + hash(ix + 29, iz + 23, ts)) * TS;
      if (nearAirport(terrain.airports, x, z, 40)) continue;
      const th = terrain.height(x, z);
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
