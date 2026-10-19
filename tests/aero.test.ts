import { describe, expect, test } from 'bun:test';
import {
  AOACRIT,
  CD0,
  dragCoef,
  dragForce,
  GE_RANGE,
  groundEffect,
  K,
  liftCoef,
  liftForce,
  TMAX,
  thrustForce,
  VMO,
} from '../src/core/aero.ts';

describe('liftCoef', () => {
  test('linear slope between zero alpha and the critical alpha', () => {
    const cl0 = liftCoef(0, 0);
    const clMax = liftCoef(AOACRIT, 0);
    const mid = liftCoef(AOACRIT / 2, 0);
    expect(mid).toBeCloseTo((cl0 + clMax) / 2, 6);
    expect(cl0).toBeCloseTo(0.3, 6);
    expect(clMax).toBeCloseTo(1.35, 6);
  });

  test('symmetric slope around the cambered zero-lift offset', () => {
    const x = AOACRIT / 2;
    const cl0 = liftCoef(0, 0);
    expect(liftCoef(-x, 0) - cl0).toBeCloseTo(-(liftCoef(x, 0) - cl0), 6);
    expect(liftCoef(-(AOACRIT + 0.1), 0)).toBeCloseTo(-liftCoef(AOACRIT + 0.1, 0), 6);
  });

  test('decays past the critical alpha but keeps positive lift', () => {
    const clMax = liftCoef(AOACRIT, 0);
    const post = liftCoef(AOACRIT + 0.1, 0);
    expect(post).toBeLessThan(clMax);
    expect(post).toBeGreaterThan(0);
    const deep = liftCoef(AOACRIT + 1, 0);
    expect(deep).toBeCloseTo(0.3 * clMax, 6);
  });

  test('flaps raise both the zero-alpha and maximum lift', () => {
    expect(liftCoef(0, 1)).toBeGreaterThan(liftCoef(0, 0));
    expect(liftCoef(AOACRIT, 1)).toBeGreaterThan(liftCoef(AOACRIT, 0));
    expect(liftCoef(AOACRIT / 2, 1)).toBeGreaterThan(liftCoef(AOACRIT / 2, 0));
  });
});

describe('groundEffect', () => {
  test('full at the surface, ramping linearly to zero at GE_RANGE', () => {
    expect(groundEffect(0.001)).toBeCloseTo(1 - 0.001 / GE_RANGE, 6);
    expect(groundEffect(GE_RANGE / 2)).toBeCloseTo(0.5, 6);
  });

  test('zero at and above the band, and below ground', () => {
    expect(groundEffect(GE_RANGE)).toBe(0);
    expect(groundEffect(GE_RANGE + 100)).toBe(0);
    expect(groundEffect(-1)).toBe(0);
  });
});

describe('dragCoef', () => {
  test('clean airframe sits at the parasitic floor', () => {
    expect(dragCoef(0, 0, 0, 0)).toBeCloseTo(CD0, 6);
  });

  test('induced drag grows with the square of the lift coefficient', () => {
    const one = dragCoef(1, 0, 0, 0) - CD0;
    const two = dragCoef(2, 0, 0, 0) - CD0;
    expect(two).toBeCloseTo(4 * one, 6);
  });

  test('gear and flaps add drag', () => {
    expect(dragCoef(0, 0, 1, 0)).toBeGreaterThan(dragCoef(0, 0, 0, 0));
    expect(dragCoef(0, 0, 0, 1)).toBeGreaterThan(dragCoef(0, 0, 0, 0));
  });

  test('ground effect cuts induced drag but not parasitic drag', () => {
    const clean = dragCoef(1, 0, 0, 0) - CD0;
    const inGroundEffect = dragCoef(1, 1, 0, 0) - CD0;
    expect(inGroundEffect).toBeCloseTo(0.65 * clean, 6);
    expect(dragCoef(0, 1, 0, 0)).toBeCloseTo(CD0, 6);
  });
});

describe('forces', () => {
  test('lift and drag scale with dynamic pressure (v^2)', () => {
    const l1 = liftForce(50, 1, 0);
    const l2 = liftForce(100, 1, 0);
    expect(l2).toBeCloseTo(4 * l1, 6);
    const d1 = dragForce(50, 0.1);
    const d2 = dragForce(100, 0.1);
    expect(d2).toBeCloseTo(4 * d1, 6);
    expect(l1).toBeCloseTo(K * 2500, 6);
  });

  test('ground effect boosts lift up to 22 percent', () => {
    const clean = liftForce(60, 1, 0);
    const boosted = liftForce(60, 1, 1);
    expect(boosted).toBeCloseTo(1.22 * clean, 6);
  });

  test('thrust peaks at zero airspeed and dies at VMO', () => {
    expect(thrustForce(1, 0)).toBeCloseTo(TMAX, 6);
    expect(thrustForce(1, VMO)).toBe(0);
    expect(thrustForce(1, VMO + 50)).toBe(0);
    expect(thrustForce(0, 0)).toBe(0);
    expect(thrustForce(0.5, VMO / 2)).toBeCloseTo(TMAX * 0.25, 6);
  });
});
