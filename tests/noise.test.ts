import { describe, expect, test } from 'bun:test';
import {
  clamp,
  cross,
  dot,
  fbm,
  fbm3,
  fbmRidge,
  hash,
  hash3,
  mulberry32,
  norm,
  smooth,
  vnoise,
  vnoise3,
} from '../src/core/noise.ts';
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

  test('seed changes the hash, seed 0 matches unseeded', () => {
    expect(hash(1, 2, 7)).not.toBe(hash(1, 2, 8));
    expect(hash(1, 2, 7)).not.toBe(hash(1, 2));
    expect(hash(1, 2, 0)).toBe(hash(1, 2));
    expect(hash(1, 2, 7)).toBe(hash(1, 2, 7));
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

describe('hash3', () => {
  test('deterministic and in [0, 1]', () => {
    expect(hash3(1, 2, 3)).toBe(hash3(1, 2, 3));
    for (const [x, y, z] of [
      [0, 0, 0],
      [-5, 7, -9],
      [12345, -6789, 2026],
    ]) {
      const h = hash3(x, y, z);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  test('different coords give different values', () => {
    expect(hash3(1, 2, 3)).not.toBe(hash3(1, 3, 2));
    expect(hash3(1, 2, 3)).not.toBe(hash3(1, 2, 4));
  });
});

describe('vnoise3', () => {
  test('equals hash3 at integer lattice points', () => {
    expect(vnoise3(3, 5, 7)).toBeCloseTo(hash3(3, 5, 7), 10);
    expect(vnoise3(-2, 8, -4)).toBeCloseTo(hash3(-2, 8, -4), 10);
  });

  test('stays in [0, 1]', () => {
    for (let i = 0; i < 50; i++) {
      const v = vnoise3(i * 0.37, i * 0.91, i * -0.53);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('fbm3', () => {
  test('stays in [0, 1)', () => {
    for (let i = 0; i < 50; i++) {
      const v = fbm3(i * 1.31, i * -0.77, i * 0.19);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  test('time axis changes the field', () => {
    let diffs = 0;
    for (let i = 0; i < 20; i++) {
      if (fbm3(i * 2.11, i * -1.37, 0) !== fbm3(i * 2.11, i * -1.37, 1.7)) diffs++;
    }
    expect(diffs).toBeGreaterThan(15);
  });

  test('octave count changes the field', () => {
    expect(fbm3(1.5, 2.5, 3.5, 3)).not.toBe(fbm3(1.5, 2.5, 3.5, 5));
  });

  test('seed changes the field, seed 0 matches unseeded', () => {
    expect(fbm3(1.5, 2.5, 3.5, 4, 11)).not.toBe(fbm3(1.5, 2.5, 3.5, 4, 12));
    expect(fbm3(1.5, 2.5, 3.5, 4, 11)).not.toBe(fbm3(1.5, 2.5, 3.5, 4));
    expect(fbm3(1.5, 2.5, 3.5, 4, 0)).toBe(fbm3(1.5, 2.5, 3.5, 4));
    expect(fbm3(1.5, 2.5, 3.5, 4, 11)).toBe(fbm3(1.5, 2.5, 3.5, 4, 11));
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

describe('mulberry32', () => {
  test('the same seed replays the same stream', () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    for (let i = 0; i < 60; i++) expect(a()).toBe(b());
  });

  test('different seeds diverge at the first draw', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  test('stays in [0, 1) and spreads over the range', () => {
    const r = mulberry32(7);
    let min = 1;
    let max = 0;
    for (let i = 0; i < 2000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    expect(min).toBeLessThan(0.05);
    expect(max).toBeGreaterThan(0.95);
  });
});
