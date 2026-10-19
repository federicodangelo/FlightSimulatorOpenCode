import { describe, expect, test } from 'bun:test';
import {
  aBoxVisible,
  boxInside,
  frustumPlanes,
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
