import { describe, expect, test } from 'bun:test';
import { clamp, cross, dot, fbm, fbmRidge, hash, norm, smooth, vnoise } from '../src/core/noise.ts';
import { TerrainFieldFbm } from '../src/core/terrain.ts';

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('hash', () => {
  test('deterministic and in [0, 1]', () => {
    expect(hash(1, 2)).toBe(hash(1, 2));
    for (const [x, y] of [
      [0, 0],
      [-5, 7],
      [12345, -6789],
    ]) {
      const h = hash(x, y);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  test('different coords give different values', () => {
    expect(hash(1, 2)).not.toBe(hash(2, 1));
    expect(hash(1, 2)).not.toBe(hash(1, 3));
  });
});

describe('smooth', () => {
  test('endpoints and midpoint', () => {
    expect(smooth(0)).toBe(0);
    expect(smooth(1)).toBe(1);
    expect(smooth(0.5)).toBeCloseTo(0.5, 10);
  });
});

describe('vnoise', () => {
  test('equals hash at integer lattice points', () => {
    expect(vnoise(3, 5)).toBeCloseTo(hash(3, 5), 10);
    expect(vnoise(-2, 8)).toBeCloseTo(hash(-2, 8), 10);
  });

  test('stays in [0, 1]', () => {
    for (let i = 0; i < 50; i++) {
      const v = vnoise(i * 0.37, i * 0.91);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('fbm / fbmRidge', () => {
  test('fbm stays in [0, 1)', () => {
    for (let i = 0; i < 50; i++) {
      const v = fbm(i * 1.31, i * -0.77);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  test('fbmRidge stays in [0, 1]', () => {
    for (let i = 0; i < 50; i++) {
      const v = fbmRidge(i * 2.13, i * 0.29);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('TerrainFieldFbm', () => {
  test('same seed produces identical terrain', () => {
    const a = new TerrainFieldFbm(lcg(42));
    const b = new TerrainFieldFbm(lcg(42));
    for (const [x, z] of [
      [0, 0],
      [1234, -5678],
      [-9999, 333],
    ]) {
      expect(a.height(x, z)).toBe(b.height(x, z));
    }
    expect(a.treeSeed()).toEqual(b.treeSeed());
  });

  test('different seeds produce different terrain', () => {
    const a = new TerrainFieldFbm(lcg(1));
    const b = new TerrainFieldFbm(lcg(2));
    expect(a.height(500, 500)).not.toBe(b.height(500, 500));
  });

  test('reseed changes the field', () => {
    const f = new TerrainFieldFbm(lcg(7));
    const h0 = f.height(100, 100);
    f.reseed(lcg(8));
    expect(f.height(100, 100)).not.toBe(h0);
  });

  test('height is finite everywhere sampled', () => {
    const f = new TerrainFieldFbm(lcg(99));
    for (let i = 0; i < 30; i++) {
      const h = f.height(i * 317 - 5000, i * -491 + 5000);
      expect(Number.isFinite(h)).toBe(true);
    }
  });
});

describe('vector helpers', () => {
  test('clamp', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  test('cross product', () => {
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(cross([0, 1, 0], [1, 0, 0])).toEqual([0, 0, -1]);
  });

  test('dot product', () => {
    expect(dot([1, 2, 3], [4, 5, 6])).toBe(32);
    expect(dot([1, 0, 0], [0, 1, 0])).toBe(0);
  });

  test('norm unitizes', () => {
    const n = norm([3, 0, 0]);
    expect(n).toEqual([1, 0, 0]);
    expect(Math.hypot(...norm([2, -3, 6]))).toBeCloseTo(1, 10);
  });
});
