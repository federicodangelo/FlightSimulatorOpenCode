import { describe, expect, test } from 'bun:test';
import { crossesRing, RING_PTS } from '../src/core/rings.ts';
import type { Ring } from '../src/core/types.ts';

export function makeRing(over: Partial<Ring> = {}): Ring {
  return {
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    nz: 1,
    r: 70,
    flash: 0,
    kind: 0,
    baseY: 0,
    amp: 0,
    spd: 0,
    ph: 0,
    ...over,
  };
}

describe('crossesRing', () => {
  test('straight pass through the center counts', () => {
    expect(crossesRing(0, 0, -10, 0, 0, 10, makeRing())).toBe(true);
  });

  test('crossing inside the radius counts', () => {
    expect(crossesRing(0, 0, -10, 50, 0, 10, makeRing())).toBe(true);
    expect(crossesRing(0, 0, -10, 0, 60, 10, makeRing())).toBe(true);
  });

  test('crossing outside the radius does not count', () => {
    expect(crossesRing(71, 0, -10, 71, 0, 10, makeRing())).toBe(false);
    expect(crossesRing(0, 71, -10, 0, 71, 10, makeRing())).toBe(false);
  });

  test('no plane crossing means no score', () => {
    expect(crossesRing(0, 0, -10, 0, 0, -5, makeRing())).toBe(false);
    expect(crossesRing(0, 0, 5, 0, 0, 10, makeRing())).toBe(false);
    expect(crossesRing(0, 0, -10, 0, 0, -10, makeRing())).toBe(false);
  });

  test('moving inside the ring plane counts when within radius', () => {
    expect(crossesRing(0, 0, 0, 30, 0, 0, makeRing())).toBe(true);
    expect(crossesRing(80, 0, 0, 80, 0, 0, makeRing())).toBe(false);
  });

  test('small ring radius applies', () => {
    const small = makeRing({ r: 45 });
    expect(crossesRing(0, 0, -10, 40, 0, 10, small)).toBe(true);
    expect(crossesRing(46, 0, -10, 46, 0, 10, small)).toBe(false);
  });

  test('rotated ring normal is respected', () => {
    const r = makeRing({ nx: 1, nz: 0 });
    expect(crossesRing(-10, 0, 0, 10, 0, 0, r)).toBe(true);
    expect(crossesRing(0, 0, -100, 0, 0, 100, r)).toBe(false);
  });

  test('ring center offset in x/z is respected', () => {
    const r = makeRing({ x: 100, z: 0 });
    expect(crossesRing(100, 0, -10, 100, 0, 10, r)).toBe(true);
    expect(crossesRing(0, 0, -10, 0, 0, 10, r)).toBe(false);
  });
});

describe('RING_PTS', () => {
  test('points per kind', () => {
    expect(RING_PTS).toEqual([1, 2, 3, 5]);
  });
});
