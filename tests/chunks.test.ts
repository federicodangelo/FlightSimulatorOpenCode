import { describe, expect, test } from 'bun:test';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import type { Vec3 } from '../src/core/types.ts';
import {
  bakeChunk,
  CHUNK_CELL,
  ChunkStore,
  type ChunkStoreEntry,
  nextRebakeEntry,
} from '../src/render/chunks.ts';

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('bakeChunk', () => {
  test('emits 3 LODs with skirt rings and in-range indices', () => {
    const b = bakeChunk(
      0,
      0,
      () => 0,
      () => 1,
    );
    expect(b.lods.length).toBe(3);
    for (let lod = 0; lod < 3; lod++) {
      const n = 16 >> lod;
      const s = n + 1;
      const nv = s * s + 4 * s;
      const { verts, idx, nVerts, nTris } = b.lods[lod];
      expect(nVerts).toBe(nv);
      expect(verts.length).toBe(nv * 9);
      expect(idx.length).toBe(n * n * 6 + 4 * n * 6);
      expect(nTris).toBe(idx.length / 3);
      for (let k = 0; k < idx.length; k++) expect(idx[k]).toBeLessThan(nVerts);
    }
  });

  test('interior and boundary heights land on the shared lattice', () => {
    const f = new TerrainFieldFbm(lcg(3));
    const b = bakeChunk(
      1120,
      2240,
      (x, z) => f.height(x, z),
      () => 1,
    );
    for (let lod = 0; lod < 3; lod++) {
      const step = 70 << lod;
      const s = (16 >> lod) + 1;
      const v = b.lods[lod].verts;
      for (let a = 0; a < s; a++) {
        for (let bb = 0; bb < s; bb++) {
          const vi = (a * s + bb) * 9;
          const x = 1120 + a * step;
          const z = 2240 + bb * step;
          expect(v[vi + 1]).toBe(Math.fround(f.height(x, z)));
        }
      }
    }
  });

  test('shared border vertices match the east neighbor exactly', () => {
    const f = new TerrainFieldFbm(lcg(11));
    const height = (x: number, z: number) => f.height(x, z);
    const a0 = bakeChunk(0, 0, height, () => 1);
    const a1 = bakeChunk(CHUNK_CELL, 0, height, () => 1);
    for (let lod = 0; lod < 3; lod++) {
      const n = 16 >> lod;
      const s = n + 1;
      const av = a0.lods[lod].verts;
      const bv = a1.lods[lod].verts;
      for (let b = 0; b < s; b++) {
        const ai = (n * s + b) * 9;
        const bi = b * 9;
        for (let c = 0; c < 9; c++) expect(av[ai + c]).toBe(bv[bi + c]);
      }
    }
  });

  test('shared border vertices match the north neighbor exactly', () => {
    const f = new TerrainFieldFbm(lcg(11));
    const height = (x: number, z: number) => f.height(x, z);
    const a0 = bakeChunk(0, 0, height, () => 1);
    const a1 = bakeChunk(0, CHUNK_CELL, height, () => 1);
    for (let lod = 0; lod < 3; lod++) {
      const n = 16 >> lod;
      const s = n + 1;
      const av = a0.lods[lod].verts;
      const bv = a1.lods[lod].verts;
      for (let a = 0; a < s; a++) {
        const ai = (a * s + n) * 9;
        const bi = a * s * 9;
        for (let c = 0; c < 9; c++) expect(av[ai + c]).toBe(bv[bi + c]);
      }
    }
  });

  test('boundary normals are not one-sided even on rough terrain', () => {
    const f = new TerrainFieldFbm(lcg(5));
    const b = bakeChunk(
      0,
      0,
      (x, z) => f.height(x, z),
      () => 1,
    );
    const lod = b.lods[0];
    const s = 17;
    const step = 70;
    const x = 16 * step;
    const z = 3 * step;
    const hL = f.height(x - step, z);
    const hR = f.height(x + step, z);
    const hB = f.height(x, z - step);
    const hF = f.height(x, z + step);
    const len = Math.hypot(-(hR - hL) / step, 1, -(hF - hB) / step);
    const ref = [-(hR - hL) / step / len, 1 / len, -(hF - hB) / step / len];
    const vi = (16 * s + 3) * 9;
    const got = [lod.verts[vi + 6], lod.verts[vi + 7], lod.verts[vi + 8]];
    for (let c = 0; c < 3; c++) expect(got[c]).toBeCloseTo(ref[c], 5);
  });

  // Geometric cross-product normals point into the chunk solid; the camera
  // view matrix has determinant -1, so with default frontFace(CCW) the
  // outward-facing faces still read as front faces for CULL_FACE BACK.
  test('triangle cross normals point into the chunk solid', () => {
    const b = bakeChunk(
      0,
      0,
      () => 0,
      () => 1,
    );
    for (let lod = 0; lod < 3; lod++) {
      const n = 16 >> lod;
      const step = 70 << lod;
      const { verts, idx } = b.lods[lod];
      const pos = (vi: number): Vec3 => [verts[vi * 9], verts[vi * 9 + 1], verts[vi * 9 + 2]];
      for (let t = 0; t < n * n * 2; t++) {
        const p0 = pos(idx[t * 3]);
        const p1 = pos(idx[t * 3 + 1]);
        const p2 = pos(idx[t * 3 + 2]);
        const ny = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
        expect(ny).toBeCloseTo(-step * step, 3);
      }
      const skirt0 = n * n * 2;
      const want: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (let e = 0; e < 4; e++) {
        for (let t = 0; t < n * 2; t++) {
          const p0 = pos(idx[(skirt0 + e * n * 2 + t) * 3]);
          const p1 = pos(idx[(skirt0 + e * n * 2 + t) * 3 + 1]);
          const p2 = pos(idx[(skirt0 + e * n * 2 + t) * 3 + 2]);
          const nx = (p1[1] - p0[1]) * (p2[2] - p0[2]) - (p1[2] - p0[2]) * (p2[1] - p0[1]);
          const ny = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
          const nz = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
          expect(nx).toBeCloseTo(want[e][0] * step * step, 3);
          expect(ny).toBeCloseTo(0, 3);
          expect(nz).toBeCloseTo(want[e][1] * step * step, 3);
        }
      }
    }
  });
});

describe('nextRebakeEntry', () => {
  type E = ChunkStoreEntry<number>;
  const at = (cx: number, cz: number): E => ({ cx, cz, value: 0 });
  const keyOf = (e: E | null): string | null => (e === null ? null : `${e.cx},${e.cz}`);

  test('empty store yields nothing', () => {
    expect(nextRebakeEntry([], -1)).toBeNull();
  });

  test('walks every cell once before wrapping', () => {
    const cells = [at(0, 0), at(4, -2), at(-3, 5), at(1, 1)];
    const seen: string[] = [];
    let key = -1;
    for (let i = 0; i < cells.length; i++) {
      const e = nextRebakeEntry(cells, key);
      expect(e).not.toBeNull();
      seen.push(keyOf(e) as string);
      key = ChunkStore.key((e as E).cx, (e as E).cz);
    }
    expect(new Set(seen).size).toBe(cells.length);
    // The cursor wrapped back to the lowest key instead of stalling.
    expect(nextRebakeEntry(cells, key)).toEqual(cells.reduce((a, b) => (a.cx < b.cx ? a : b)));
  });

  test('survives an entry inserted ahead of the cursor', () => {
    // The old positional cursor pointed at a different cell whenever the store
    // changed shape, so the same chunk got rebaked while others never did.
    const cells = [at(2, 0), at(3, 0), at(4, 0)];
    const first = nextRebakeEntry(cells, -1) as E;
    const k1 = ChunkStore.key(first.cx, first.cz);
    const second = nextRebakeEntry(cells, k1) as E;
    const k2 = ChunkStore.key(second.cx, second.cz);
    // A cell now resident behind the cursor must not pull it backwards.
    const withNew = [at(1, 0), ...cells, at(9, 9)];
    const third = nextRebakeEntry(withNew, k2) as E;
    expect(ChunkStore.key(third.cx, third.cz)).toBeGreaterThan(k2);
    expect([third.cx, third.cz]).not.toEqual([first.cx, first.cz]);
    expect([third.cx, third.cz]).not.toEqual([second.cx, second.cz]);
  });

  test('the cell the cursor just visited is skipped even if re-added', () => {
    const a = at(0, 0);
    const b = at(0, 1);
    const k = ChunkStore.key(a.cx, a.cz);
    expect(keyOf(nextRebakeEntry([b, a], k))).toBe('0,1');
  });
});
