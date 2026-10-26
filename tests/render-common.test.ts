import { describe, expect, test } from 'bun:test';
import {
  aBoxVisible,
  boxInside,
  frustumPlanes,
  pushSprite,
  pushVertex,
  quadVisible,
  shadowFactor,
} from '../src/render/mesh/common.ts';
import { makeWorld } from './renderhelpers.ts';

const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const ortho = new Float32Array([0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, -2, 1]);

describe('frustumPlanes', () => {
  test('orthographic frustum yields six normalized planes', () => {
    const pl = frustumPlanes(identity, ortho);
    expect(pl.length).toBe(24);
    for (let i = 0; i < 6; i++) {
      const l = Math.hypot(pl[i * 4], pl[i * 4 + 1], pl[i * 4 + 2]);
      expect(l).toBeCloseTo(1, 5);
    }
    expect(pl[0]).toBeCloseTo(1, 5);
    expect(pl[3]).toBeCloseTo(2, 5);
    expect(pl[4]).toBeCloseTo(-1, 5);
    expect(pl[7]).toBeCloseTo(2, 5);
    expect(pl[9]).toBeCloseTo(1, 5);
    expect(pl[11]).toBeCloseTo(1, 5);
    expect(pl[13]).toBeCloseTo(-1, 5);
    expect(pl[15]).toBeCloseTo(1, 5);
    expect(pl[18]).toBeCloseTo(-1, 5);
    expect(pl[19]).toBeCloseTo(-1, 5);
    expect(pl[22]).toBeCloseTo(1, 5);
    expect(pl[23]).toBeCloseTo(3, 5);
  });
});

describe('aBoxVisible', () => {
  const pl = frustumPlanes(identity, ortho);

  test('box fully inside the frustum is visible', () => {
    expect(aBoxVisible(pl, -1, -0.5, -2, 1, 0.5, -1.5)).toBe(true);
  });

  test('box beyond the right plane is culled', () => {
    expect(aBoxVisible(pl, 10, -0.5, -2, 11, 0.5, -1.5)).toBe(false);
  });

  test('box in front of the near plane is culled', () => {
    expect(aBoxVisible(pl, -1, -0.5, 0, 1, 0.5, 1)).toBe(false);
  });

  test('box straddling a plane is visible', () => {
    expect(aBoxVisible(pl, -1, -0.5, -2, 1, 0.5, -0.5)).toBe(true);
  });
});

describe('boxInside', () => {
  const pl = frustumPlanes(identity, ortho);

  test('box fully inside the frustum is inside', () => {
    expect(boxInside(pl, -1, -0.5, -2, 1, 0.5, -1.5)).toBe(true);
  });

  test('box straddling a plane is not fully inside', () => {
    expect(boxInside(pl, -2.5, -0.5, -2, 0, 0.5, -1.5)).toBe(false);
  });

  test('box beyond a plane is not inside', () => {
    expect(boxInside(pl, 10, -0.5, -2, 11, 0.5, -1.5)).toBe(false);
  });
});

describe('quadVisible', () => {
  const pl = frustumPlanes(identity, ortho);

  test('quad inside the frustum is visible', () => {
    expect(quadVisible(pl, -0.5, 0, -2, 0.5, 0, -2, 0.5, 0, -2.5, -0.5, 0, -2.5)).toBe(true);
  });

  test('quad fully beyond a plane is culled', () => {
    expect(quadVisible(pl, 3, 0, -2, 4, 0, -2, 4, 0, -2.5, 3, 0, -2.5)).toBe(false);
  });

  test('quad straddling a plane is visible', () => {
    expect(quadVisible(pl, 1, 0, -2, 3, 0, -2, 3, 0, -2.5, 1, 0, -2.5)).toBe(true);
  });
});

describe('shadowFactor', () => {
  test('stays within shade bounds for any point', () => {
    const world = makeWorld(1);
    for (const [x, z] of [
      [0, 0],
      [500, -800],
      [-3000, 2200],
    ]) {
      const f = shadowFactor(world, x, z);
      expect(f).toBeGreaterThanOrEqual(0.72);
      expect(f).toBeLessThanOrEqual(1);
    }
  });

  test('is deterministic for seeded worlds', () => {
    const a = shadowFactor(makeWorld(7), 1234, -5678);
    const b = shadowFactor(makeWorld(7), 1234, -5678);
    expect(a).toBe(b);
  });
});

describe('pushVertex / pushSprite', () => {
  test('writes interleaved records and advances by their stride', () => {
    const d = new Float32Array(14);
    const o = pushVertex(d, 0, 1, 2, 3, 0.25, 0.5, 0.75, 1);
    expect(o).toBe(7);
    expect(Array.from(d.subarray(0, 7))).toEqual([1, 2, 3, 0.25, 0.5, 0.75, 1]);
    expect(pushSprite(d, 7, 4, 5, 6, 0, 1, 0.5)).toBe(13);
    expect(Array.from(d.subarray(7, 13))).toEqual([4, 5, 6, 0, 1, 0.5]);
  });

  test('a push that exactly fills the buffer still writes', () => {
    const d = new Float32Array(7);
    expect(pushVertex(d, 0, 1, 1, 1, 1, 1, 1, 1)).toBe(7);
    expect(d[6]).toBe(1);
  });

  test('a full buffer drops the record instead of throwing', () => {
    const d = new Float32Array(7);
    d.fill(9);
    expect(pushVertex(d, 7, 1, 1, 1, 1, 1, 1, 1)).toBe(7);
    expect(pushSprite(d, 7, 1, 1, 1, 1, 1, 1)).toBe(7);
    expect(d[0]).toBe(9);
    expect(d[6]).toBe(9);
  });

  test('dropped pushes never advance the offset, keeping later geometry aligned', () => {
    // Callers chain `o = ctx.pushV(...)`. A dropped vertex that bumped the
    // offset anyway would reassemble every following triangle from the wrong
    // vertices; dropping without advancing just stops drawing what no longer
    // fits, and the uploaded count stays exactly what was written.
    const d = new Float32Array(21);
    let o = 0;
    for (let i = 0; i < 40; i++) o = pushVertex(d, o, i, i, i, 1, 1, 1, 1);
    expect(o).toBe(21);
    expect(Array.from(d.subarray(14, 21))).toEqual([2, 2, 2, 1, 1, 1, 1]);

    const s = new Float32Array(12);
    let p = 0;
    for (let i = 0; i < 10; i++) p = pushSprite(s, p, i, i, i, 0, 0, 1);
    expect(p).toBe(12);
    expect(Array.from(s.subarray(6, 12))).toEqual([1, 1, 1, 0, 0, 1]);
  });
});
