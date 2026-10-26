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

  test('seeded flocks clear the terrain they were seeded over', () => {
    // The opening flocks used to be placed at an absolute altitude band, so on
    // a plateau or ridge higher than that band they were inside the hillside
    // until the cull cycle replaced them. The band is a clearance above ground,
    // like the respawn path does.
    const ridge = 1200;
    for (let seed = 1; seed <= 8; seed++) {
      const flocks = new Flocks(() => ridge, lcg(seed));
      for (const f of flocks.list) {
        expect(f.y).toBeGreaterThanOrEqual(ridge + 250);
        expect(f.y).toBeLessThan(ridge + 900);
      }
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

  test('far flocks are culled and a fresh one spawns near the plane, facing it', () => {
    const plane = new Plane(flat);
    const flocks = new Flocks(flat, lcg(1));
    const f = flocks.list[0];
    f.x = plane.x + 9000;
    f.z = plane.z;
    flocks.update(1 / 60, plane);
    expect(flocks.list.length).toBe(4);
    expect(flocks.list.includes(f)).toBe(false);
    const nf = flocks.list[flocks.list.length - 1];
    const d = Math.hypot(nf.x - plane.x, nf.z - plane.z);
    expect(d).toBeGreaterThanOrEqual(1500);
    expect(d).toBeLessThanOrEqual(2700);
    const toPlane = Math.atan2(plane.z - nf.z, plane.x - nf.x);
    let diff = Math.atan2(Math.sin(nf.a - toPlane), Math.cos(nf.a - toPlane));
    if (diff < 0) diff = -diff;
    expect(diff).toBeLessThanOrEqual(0.6);
  });

  test('flocks beyond cull distance are removed and count is kept topped up', () => {
    const plane = new Plane(flat);
    const flocks = new Flocks(flat, lcg(1));
    for (const f of flocks.list) {
      f.x = plane.x + 6000;
      f.z = plane.z + 6000;
    }
    flocks.update(1 / 60, plane);
    expect(flocks.list.length).toBe(4);
    for (const f of flocks.list)
      expect(Math.hypot(f.x - plane.x, f.z - plane.z)).toBeLessThanOrEqual(4500);
  });

  test('fresh flocks spawn above terrain', () => {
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
