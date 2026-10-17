import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { Weather } from '../src/core/weather.ts';

const flat = () => 0;

function make() {
  const plane = new Plane(flat);
  const weather = new Weather(flat);
  return { plane, weather };
}

describe('Weather constructor', () => {
  test('generates 70 clouds within bounds', () => {
    const { weather } = make();
    expect(weather.clouds.length).toBe(70);
    for (const c of weather.clouds) {
      expect(Math.abs(c.x)).toBeLessThanOrEqual(3200);
      expect(Math.abs(c.z)).toBeLessThanOrEqual(3200);
      expect(c.y).toBeGreaterThanOrEqual(800);
      expect(c.y).toBeLessThan(1400);
      expect(c.puffs.length).toBeGreaterThanOrEqual(3);
      expect(c.puffs.length).toBeLessThanOrEqual(5);
      for (const p of c.puffs) {
        expect(p.r).toBeGreaterThanOrEqual(55);
        expect(p.r).toBeLessThan(115);
      }
    }
  });

  test('shadow circles match puff count and radius', () => {
    const { weather } = make();
    let puffs = 0;
    for (const c of weather.clouds) puffs += c.puffs.length;
    expect(weather.shadowCircles.length).toBe(puffs * 3);
    let i = 0;
    for (const c of weather.clouds)
      for (const p of c.puffs) {
        expect(weather.shadowCircles[i]).toBeCloseTo(c.x + p.dx, 2);
        expect(weather.shadowCircles[i + 1]).toBeCloseTo(c.z + p.dz, 2);
        expect(weather.shadowCircles[i + 2]).toBeCloseTo(p.r * 0.9, 2);
        i += 3;
      }
  });

  test('shadow cells index valid circle slots', () => {
    const { weather } = make();
    let total = 0;
    for (const list of weather.shadowCells.values()) {
      for (const idx of list) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx * 3 + 2).toBeLessThan(weather.shadowCircles.length);
        total++;
      }
    }
    expect(total).toBe(weather.shadowCircles.length / 3);
  });

  test('generates 4 flocks with matching phase arrays', () => {
    const { weather } = make();
    expect(weather.flocks.length).toBe(4);
    for (const f of weather.flocks) {
      expect(f.n).toBeGreaterThanOrEqual(7);
      expect(f.n).toBeLessThanOrEqual(12);
      expect(f.ph.length).toBe(f.n);
      expect(f.y).toBeGreaterThanOrEqual(250);
      expect(f.y).toBeLessThan(900);
      expect(f.spd).toBeGreaterThanOrEqual(14);
      expect(f.spd).toBeLessThan(24);
    }
  });

  test('generates 2 rain zones with fogs inside them', () => {
    const { weather } = make();
    expect(weather.zones.length).toBe(2);
    expect(weather.fogs.length).toBeGreaterThanOrEqual(16);
    expect(weather.fogs.length).toBeLessThanOrEqual(24);
    for (const z of weather.zones) {
      expect(z.r).toBeGreaterThanOrEqual(700);
      expect(z.r).toBeLessThan(1100);
    }
    for (const f of weather.fogs) {
      expect(f.r).toBeGreaterThanOrEqual(140);
      expect(f.r).toBeLessThan(320);
      expect(f.y).toBeGreaterThanOrEqual(60);
      expect(f.y).toBeLessThan(320);
      const inside = weather.zones.some((z) => (f.x - z.x) ** 2 + (f.z - z.z) ** 2 <= z.r * z.r);
      expect(inside).toBe(true);
    }
  });

  test('fog banks sit above terrain height', () => {
    const plane = new Plane(() => 0);
    const weather = new Weather(() => 500);
    for (const f of weather.fogs) expect(f.y).toBeGreaterThanOrEqual(560);
    expect(plane.x).toBe(0);
  });
});

describe('Weather.update', () => {
  test('advances time', () => {
    const { plane, weather } = make();
    weather.update(0.016, plane);
    weather.update(0.016, plane);
    expect(weather.t).toBeCloseTo(0.032, 10);
  });

  test('nearby flocks drift slowly', () => {
    const { plane, weather } = make();
    const f = weather.flocks[0];
    f.x = plane.x + 100;
    f.z = plane.z + 100;
    const x0 = f.x;
    const z0 = f.z;
    weather.update(0.016, plane);
    const moved = Math.hypot(f.x - x0, f.z - z0);
    expect(moved).toBeLessThan(1);
  });

  test('far flocks respawn near the plane, facing it', () => {
    const { plane, weather } = make();
    for (const f of weather.flocks) {
      f.x = plane.x + 90000;
      f.z = plane.z + 90000;
    }
    weather.update(0.016, plane);
    for (const f of weather.flocks) {
      const d = Math.hypot(f.x - plane.x, f.z - plane.z);
      expect(d).toBeGreaterThanOrEqual(1500);
      expect(d).toBeLessThanOrEqual(2700);
      expect(f.y).toBeGreaterThanOrEqual(150);
      expect(f.y).toBeLessThan(650);
      const toward = Math.atan2(plane.z - f.z, plane.x - f.x);
      let diff = f.a - toward;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      expect(Math.abs(diff)).toBeLessThanOrEqual(0.6);
    }
  });
});
