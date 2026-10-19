import { describe, expect, test } from 'bun:test';
import { Flocks } from '../src/core/flocks.ts';
import { Plane } from '../src/core/plane.ts';

const flat = () => 0;

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('Flocks constructor', () => {
  test('generates 4 flocks with matching phase arrays', () => {
    const flocks = new Flocks(flat, lcg(1));
    expect(flocks.list.length).toBe(4);
    for (const f of flocks.list) {
      expect(f.n).toBeGreaterThanOrEqual(7);
      expect(f.n).toBeLessThanOrEqual(12);
      expect(f.ph.length).toBe(f.n);
      expect(f.y).toBeGreaterThanOrEqual(250);
      expect(f.y).toBeLessThan(900);
      expect(f.spd).toBeGreaterThanOrEqual(14);
      expect(f.spd).toBeLessThan(24);
    }
  });
});

describe('Flocks.update', () => {
  test('nearby flocks drift slowly', () => {
    const plane = new Plane(flat);
    const flocks = new Flocks(flat, lcg(1));
    const f = flocks.list[0];
    f.x = plane.x + 100;
    f.z = plane.z + 100;
    const x0 = f.x;
    flocks.update(1 / 60, plane);
    expect(Math.abs(f.x - x0)).toBeLessThan(1);
  });

  test('far flocks respawn near the plane, facing it', () => {
    const plane = new Plane(flat);
    const flocks = new Flocks(flat, lcg(1));
    const f = flocks.list[0];
    f.x = plane.x + 9000;
    f.z = plane.z;
    flocks.update(1 / 60, plane);
    const d = Math.hypot(f.x - plane.x, f.z - plane.z);
    expect(d).toBeGreaterThanOrEqual(1500);
    expect(d).toBeLessThanOrEqual(2700);
    const toPlane = Math.atan2(plane.z - f.z, plane.x - f.x);
    let diff = Math.atan2(Math.sin(f.a - toPlane), Math.cos(f.a - toPlane));
    if (diff < 0) diff = -diff;
    expect(diff).toBeLessThanOrEqual(0.6);
  });

  test('respawned flocks stay above terrain', () => {
    const plane = new Plane(flat);
    const flocks = new Flocks(() => 400, lcg(2));
    for (const f of flocks.list) {
      f.x = plane.x + 9000;
      f.z = plane.z;
    }
    flocks.update(1 / 60, plane);
    for (const f of flocks.list) expect(f.y).toBeGreaterThanOrEqual(550);
  });
});
