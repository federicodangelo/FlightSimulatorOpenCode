import { describe, expect, test } from 'bun:test';
import { TerrainField, TerrainFieldFbm, type TerrainState } from '../src/core/terrain.ts';
import { CHUNK_CELL } from '../src/render/chunks.ts';
import { bakeTrees } from '../src/render/mesh/terrain.ts';
import { lcg } from './renderhelpers.ts';

class FlatField extends TerrainField {
  private seed: number;
  private h: number;

  constructor(seed = 7, h = 200) {
    super();
    this.seed = seed;
    this.h = h;
  }

  public heightRaw(): number {
    return this.h;
  }

  public height(): number {
    return this.h;
  }

  public reseed(): void {
    this.gen++;
    this.seed = (Math.imul(this.seed, 48271) + 11) | 0;
  }

  public treeSeed(): number {
    return this.seed;
  }

  public bakeState(): TerrainState {
    return {
      gen: this.gen,
      seed: this.seed,
      hscale: 1,
      treeSeed: this.seed,
      airports: this.airports,
    };
  }
}

const VSTRIDE = 7;
const PER_TREE = 6 * VSTRIDE;
const MAX_OVERHANG = 34 * 0.28 + 1; // largest corner offset of a triangle base

function centroidXZ(b: { verts: Float32Array }, t: number): [number, number] {
  let cx = 0;
  let cz = 0;
  for (let v = 0; v < 6; v++) {
    const i = t * PER_TREE + v * VSTRIDE;
    cx += b.verts[i];
    cz += b.verts[i + 2];
  }
  return [cx / 6, cz / 6];
}

describe('bakeTrees', () => {
  test('flat habitable chunk bakes triangle pairs with sane structure', () => {
    const b = bakeTrees(0, 0, new FlatField());
    expect(b.nTrees).toBeGreaterThan(0);
    expect(b.nTrees).toBeLessThanOrEqual(256);
    expect(b.verts.length).toBe(b.nTrees * PER_TREE);
    for (let t = 0; t < b.nTrees; t++) {
      const base = t * PER_TREE;
      for (let v = 0; v < 6; v++) {
        const i = base + v * VSTRIDE;
        const x = b.verts[i];
        const y = b.verts[i + 1];
        const z = b.verts[i + 2];
        expect(Number.isFinite(x)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(-MAX_OVERHANG);
        expect(x).toBeLessThan(CHUNK_CELL + MAX_OVERHANG);
        expect(z).toBeGreaterThanOrEqual(-MAX_OVERHANG);
        expect(z).toBeLessThan(CHUNK_CELL + MAX_OVERHANG);
        expect(y).toBeGreaterThanOrEqual(200);
        expect(y).toBeLessThanOrEqual(234);
        for (let c = 3; c <= 5; c++) {
          expect(b.verts[i + c]).toBeGreaterThanOrEqual(0);
          expect(b.verts[i + c]).toBeLessThanOrEqual(255);
        }
        expect(b.verts[i + 6]).toBe(1);
      }
      // every tree is two orthogonal triangles: 4 base verts, 2 apexes
      let top = 0;
      for (let v = 0; v < 6; v++) if (b.verts[base + v * VSTRIDE + 1] > 200.5) top++;
      expect(top).toBe(2);
    }
  });

  test('triangle verts stay within hw of the cell they belong to', () => {
    const b = bakeTrees(0, 0, new FlatField());
    const TS = 70;
    const maxHw = 34 * 0.28;
    for (let t = 0; t < b.nTrees; t++) {
      let cx = 0;
      let cz = 0;
      for (let v = 0; v < 6; v++) {
        const i = t * PER_TREE + v * VSTRIDE;
        cx += b.verts[i];
        cz += b.verts[i + 2];
      }
      cx /= 6;
      cz /= 6;
      const ix = Math.floor(cx / TS);
      const iz = Math.floor(cz / TS);
      expect(cx).toBeGreaterThanOrEqual(ix * TS - maxHw);
      expect(cx).toBeLessThanOrEqual((ix + 1) * TS + maxHw);
      expect(cz).toBeGreaterThanOrEqual(iz * TS - maxHw);
      expect(cz).toBeLessThanOrEqual((iz + 1) * TS + maxHw);
    }
  });

  test('tree centroids stay inside their chunk so no tree bakes twice', () => {
    for (const [x0, z0] of [
      [0, 0],
      [CHUNK_CELL, 0],
      [-CHUNK_CELL, -CHUNK_CELL],
    ]) {
      const b = bakeTrees(x0, z0, new FlatField());
      expect(b.nTrees).toBeGreaterThan(0);
      for (let t = 0; t < b.nTrees; t++) {
        const [cx, cz] = centroidXZ(b, t);
        expect(cx).toBeGreaterThanOrEqual(x0);
        expect(cx).toBeLessThan(x0 + CHUNK_CELL);
        expect(cz).toBeGreaterThanOrEqual(z0);
        expect(cz).toBeLessThan(z0 + CHUNK_CELL);
      }
      for (let i = 0; i < b.verts.length; i += VSTRIDE) {
        expect(b.verts[i]).toBeGreaterThanOrEqual(x0 - MAX_OVERHANG);
        expect(b.verts[i]).toBeLessThan(x0 + CHUNK_CELL + MAX_OVERHANG);
        expect(b.verts[i + 2]).toBeGreaterThanOrEqual(z0 - MAX_OVERHANG);
        expect(b.verts[i + 2]).toBeLessThan(z0 + CHUNK_CELL + MAX_OVERHANG);
      }
    }
  });

  test('same seed bakes byte-identical geometry; reseed changes it', () => {
    const f = new FlatField(101);
    const a = bakeTrees(0, 0, f);
    const b = bakeTrees(0, 0, f);
    expect(a.nTrees).toBe(b.nTrees);
    expect(a.verts).toEqual(b.verts);
    f.reseed();
    const c = bakeTrees(0, 0, f);
    expect(a.verts).not.toEqual(c.verts);
  });

  test('uninhabitable heights bake no trees (water and rock bands)', () => {
    const wet = bakeTrees(0, 0, new FlatField(3, 0));
    expect(wet.nTrees).toBe(0);
    expect(wet.verts.length).toBe(0);
    const rock = bakeTrees(0, 0, new FlatField(3, 500));
    expect(rock.nTrees).toBe(0);
  });

  test('real terrain keeps trees clear of airports', () => {
    const f = new TerrainFieldFbm(lcg(9));
    expect(f.airports.length).toBeGreaterThan(0);
    const ap = f.airports[0];
    const cx = Math.floor(ap.x / CHUNK_CELL);
    const cz = Math.floor(ap.z / CHUNK_CELL);
    const maxHw = 34 * 0.28;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const b = bakeTrees((cx + dx) * CHUNK_CELL, (cz + dz) * CHUNK_CELL, f);
        for (let i = 0; i < b.verts.length; i += VSTRIDE) {
          const d = Math.hypot(b.verts[i] - ap.x, b.verts[i + 2] - ap.z);
          expect(d).toBeGreaterThan(40 - maxHw);
        }
      }
    }
  });
});
