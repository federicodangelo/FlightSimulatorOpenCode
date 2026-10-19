import { nearAirport } from '../../core/airport.ts';
import { hash } from '../../core/noise.ts';
import type { TerrainField } from '../../core/terrain.ts';
import { CHUNK_CELLS, TS } from './common.ts';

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
