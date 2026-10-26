import { describe, expect, test } from 'bun:test';
import {
  type Airport,
  flattenHeight,
  MIN_SPACING,
  nearAirport,
  onRunway,
  placeAirports,
  runwayNumbers,
  rwyLocal,
} from '../src/core/airport.ts';
import { Plane } from '../src/core/plane.ts';
import { RingSpawner } from '../src/core/spawn.ts';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import type { Ring } from '../src/core/types.ts';

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function blankRing(): Ring {
  return {
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    nz: 0,
    r: 0,
    flash: 0,
    kind: 0,
    baseY: 0,
    amp: 0,
    spd: 0,
    ph: 0,
  };
}

function flatAirport(over: Partial<Airport> = {}): Airport {
  return {
    x: 0,
    z: 0,
    hdg: 0,
    len: 1000,
    wid: 40,
    padR: 650,
    padH: 0,
    code: 'AAA',
    numA: '36',
    numB: '18',
    ...over,
  };
}

describe('runwayNumbers', () => {
  test('heading 90 deg gives 09/27', () => {
    expect(runwayNumbers(Math.PI / 2)).toEqual(['09', '27']);
  });

  test('heading 0 gives 36/18', () => {
    expect(runwayNumbers(0)).toEqual(['36', '18']);
  });

  test('heading 350 deg rounds to 35/17', () => {
    expect(runwayNumbers((350 * Math.PI) / 180)).toEqual(['35', '17']);
  });
});

describe('placeAirports', () => {
  test('flat land yields 2-4 airports with spacing and valid data', () => {
    const aps = placeAirports(() => 100, lcg(42));
    expect(aps.length).toBeGreaterThanOrEqual(2);
    expect(aps.length).toBeLessThanOrEqual(4);
    for (const a of aps) {
      expect(a.padH).toBe(100);
      expect(a.len).toBeGreaterThan(0);
      expect(a.wid).toBeGreaterThan(0);
      expect(a.numB).toBe(runwayNumbers(a.hdg)[1]);
      expect(a.code).toMatch(/^[A-Z]{3}$/);
    }
    for (let i = 0; i < aps.length; i++)
      for (let j = i + 1; j < aps.length; j++)
        expect(Math.hypot(aps[i].x - aps[j].x, aps[i].z - aps[j].z)).toBeGreaterThanOrEqual(
          MIN_SPACING,
        );
  });

  test('water yields no airports', () => {
    expect(placeAirports(() => -50, lcg(7))).toEqual([]);
  });

  test('flat land always yields at least 2 airports across seeds', () => {
    for (let seed = 0; seed < 40; seed++)
      expect(placeAirports(() => 100, lcg(seed)).length).toBeGreaterThanOrEqual(2);
  });

  test('mountain tops are rejected', () => {
    expect(placeAirports(() => 900, lcg(7))).toEqual([]);
  });

  test('deterministic for the same seed', () => {
    const h = (x: number, _z: number) => Math.sin(x * 0.001) * 8 + 120;
    expect(placeAirports(h, lcg(11))).toEqual(placeAirports(h, lcg(11)));
  });
});

describe('flattenHeight', () => {
  const aps = placeAirports(() => 100, lcg(3));

  test('pad center is exactly pad height', () => {
    for (const a of aps) expect(flattenHeight(aps, a.x, a.z, 500)).toBe(a.padH);
  });

  test('beyond the blend ring the raw height passes through', () => {
    for (const a of aps) expect(flattenHeight(aps, a.x + a.padR + 400, a.z, 500)).toBe(500);
  });

  test('inside the blend ring the height is interpolated', () => {
    for (const a of aps) {
      const mid = flattenHeight(aps, a.x + a.padR + 150, a.z, 500);
      expect(mid).toBeGreaterThan(a.padH);
      expect(mid).toBeLessThan(500);
    }
  });
});

describe('runway geometry', () => {
  test('onRunway respects length and width', () => {
    const a = flatAirport();
    expect(onRunway(a, 0, 400)).toBe(true);
    expect(onRunway(a, 0, 600)).toBe(false);
    expect(onRunway(a, 15, 0)).toBe(true);
    expect(onRunway(a, 30, 0)).toBe(false);
    expect(onRunway(a, 30, 0, 20)).toBe(true);
  });

  test('rwyLocal projects onto the runway frame', () => {
    const [al, la] = rwyLocal(flatAirport(), 10, 300);
    expect(al).toBeCloseTo(300, 9);
    expect(la).toBeCloseTo(10, 9);
  });

  test('nearAirport honors the margin', () => {
    const a = flatAirport();
    expect(nearAirport([a], 0, 0, 0)).toBe(true);
    expect(nearAirport([a], 0, 700, 0)).toBe(false);
    expect(nearAirport([a], 0, 700, 100)).toBe(true);
  });
});

describe('TerrainFieldFbm airport integration', () => {
  test('height is flattened over every pad', () => {
    const f = new TerrainFieldFbm(lcg(42));
    for (const a of f.airports) {
      expect(f.height(a.x, a.z)).toBe(a.padH);
      expect(f.heightRaw(a.x, a.z)).toBe(a.padH);
    }
  });

  test('same seed places the same airports', () => {
    const a = new TerrainFieldFbm(lcg(5));
    const b = new TerrainFieldFbm(lcg(5));
    expect(a.airports).toEqual(b.airports);
  });

  test('reseed replaces the airport set', () => {
    const f = new TerrainFieldFbm(lcg(7));
    f.reseed(lcg(1234));
    const g = new TerrainFieldFbm(lcg(1234));
    expect(f.airports).toEqual(g.airports);
  });

  test('gen starts at 0 and increments on every reseed', () => {
    const f = new TerrainFieldFbm(lcg(9));
    expect(f.gen).toBe(0);
    f.reseed(lcg(1));
    expect(f.gen).toBe(1);
    f.reseed(lcg(2));
    expect(f.gen).toBe(2);
  });
});

describe('ring spawning avoids airports', () => {
  test('no ring lands inside the keep-out circle', () => {
    const spawner = new RingSpawner(
      () => 0,
      lcg(3),
      (x, z) => Math.hypot(x, z) < 500,
    );
    const plane = new Plane(() => 0);
    for (let i = 0; i < 60; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(Math.hypot(r.x, r.z)).toBeGreaterThanOrEqual(500);
    }
  });
});
