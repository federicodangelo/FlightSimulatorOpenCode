import { describe, expect, test } from 'bun:test';
import { alignAxes, blendPose, type PoseSample } from '../src/core/rigidbody.ts';

function pose(x: number, y: number, z: number): PoseSample {
  const F: [number, number, number] = [0, 0, -1];
  const R: [number, number, number] = [1, 0, 0];
  const U: [number, number, number] = [0, 1, 0];
  return { x, y, z, F, R, U };
}

describe('blendPose', () => {
  test('alpha 0 and 1 return the endpoints', () => {
    const a = pose(0, 0, 0);
    const b = pose(10, 20, 30);
    const at0 = blendPose(a, b, 0);
    const at1 = blendPose(a, b, 1);
    expect(at0.x).toBeCloseTo(0, 6);
    expect(at1.x).toBeCloseTo(10, 6);
    expect(at1.y).toBeCloseTo(20, 6);
  });

  test('alpha 0.5 is the midpoint', () => {
    const m = blendPose(pose(0, 0, 0), pose(10, 20, 30), 0.5);
    expect(m.x).toBeCloseTo(5, 6);
    expect(m.y).toBeCloseTo(10, 6);
    expect(m.z).toBeCloseTo(15, 6);
  });

  test('alpha is clamped to [0, 1]', () => {
    const a = pose(0, 0, 0);
    const b = pose(10, 0, 0);
    expect(blendPose(a, b, -1).x).toBeCloseTo(0, 6);
    expect(blendPose(a, b, 2).x).toBeCloseTo(10, 6);
  });

  test('axes stay orthonormal after blending', () => {
    const a = pose(0, 0, 0);
    const b = pose(1, 0, 0);
    b.F = [Math.SQRT1_2, -Math.SQRT1_2, 0];
    b.R = [Math.SQRT1_2, Math.SQRT1_2, 0];
    b.U = [0, 0, 1];
    alignAxes(b);
    const m = blendPose(a, b, 0.37);
    const dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const len = (p: number[]) => Math.sqrt(dot(p, p));
    expect(len(m.F)).toBeCloseTo(1, 6);
    expect(len(m.R)).toBeCloseTo(1, 6);
    expect(len(m.U)).toBeCloseTo(1, 6);
    expect(dot(m.F, m.R)).toBeCloseTo(0, 6);
    expect(dot(m.F, m.U)).toBeCloseTo(0, 6);
  });

  test('rendering at 75hz never steps backward between blended frames', () => {
    const dt = 1 / 60;
    let acc = 0;
    let prev = pose(0, 0, 0);
    let cur = pose(0, 0, 0);
    let lastX = -Infinity;
    for (let f = 0; f < 60; f++) {
      acc += 1 / 75;
      while (acc >= dt) {
        prev = cur;
        cur = pose(cur.x + 1, 0, 0);
        acc -= dt;
      }
      const b = blendPose(prev, cur, acc / dt);
      expect(b.x).toBeGreaterThanOrEqual(lastX - 1e-9);
      lastX = b.x;
    }
    expect(lastX).toBeGreaterThan(0);
  });
});
