import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { RingSpawner, ringKind } from '../src/core/spawn.ts';
import type { Ring } from '../src/core/types.ts';
import { lcg } from './renderhelpers.ts';

const flat = () => 0;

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

describe('RingSpawner.spawn', () => {
  test('rings always sit above terrain plus clearance', () => {
    const spawner = new RingSpawner(flat, lcg(5));
    const plane = new Plane(flat);
    for (let i = 0; i < 60; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.y).toBeGreaterThanOrEqual(200);
    }
  });

  test('elevated terrain lifts rings', () => {
    const spawner = new RingSpawner(() => 800, lcg(5));
    const plane = new Plane(flat);
    for (let i = 0; i < 30; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.y).toBeGreaterThanOrEqual(1000);
    }
  });

  test('radius matches kind', () => {
    const spawner = new RingSpawner(flat, lcg(5));
    const plane = new Plane(flat);
    for (let i = 0; i < 60; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect([45, 70]).toContain(r.r);
      if (r.kind === 2) expect(r.r).toBe(45);
      else expect(r.r).toBe(70);
    }
  });

  test('freshly spawned rings are not flashing', () => {
    const spawner = new RingSpawner(flat, lcg(5));
    const plane = new Plane(flat);
    for (let i = 0; i < 30; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.flash).toBe(0);
    }
  });

  test('bobbing metadata is well formed', () => {
    const spawner = new RingSpawner(flat, lcg(5));
    const plane = new Plane(flat);
    for (let i = 0; i < 60; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.baseY).toBe(r.y);
      expect(r.amp).toBeGreaterThanOrEqual(0);
      if (r.kind !== 1) expect(r.amp).toBe(0);
      expect(r.spd).toBeGreaterThanOrEqual(0.5);
      expect(r.spd).toBeLessThanOrEqual(1.1);
      expect(r.ph).toBeGreaterThanOrEqual(0);
      expect(r.ph).toBeLessThanOrEqual(Math.PI * 2);
    }
  });

  test('normals are unit length', () => {
    const spawner = new RingSpawner(flat, lcg(5));
    const plane = new Plane(flat);
    for (let i = 0; i < 60; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(Math.hypot(r.nx, r.nz)).toBeCloseTo(1, 9);
    }
  });

  test('a moving ring never dips its hoop into the terrain on the bob', () => {
    // Elevated ground puts the base clearance at its minimum (200 m) while the
    // mover amplitude can reach 260 m, so an untrimmed ring ends up underground
    // at the bottom of its swing (world.update: y = baseY + sin(t*spd+ph)*amp).
    const ground = 100;
    const spawner = new RingSpawner(() => ground, lcg(5));
    const plane = new Plane(flat);
    let movers = 0;
    for (let i = 0; i < 600; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      if (r.kind !== 1) continue;
      movers++;
      // The centre is the low point of the hoop, so it must stay a full radius
      // above the sampled ground.
      expect(r.baseY - r.amp).toBeGreaterThanOrEqual(ground + r.r);
    }
    expect(movers).toBeGreaterThan(0);
  });

  test('mover amplitude still reaches a useful swing on flat ground', () => {
    // The clearance clamp must not neuter movers: on open ground the full
    // amplitude range stays available.
    const spawner = new RingSpawner(flat, lcg(5));
    const plane = new Plane(flat);
    let movers = 0;
    let maxAmp = 0;
    for (let i = 0; i < 600; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      if (r.kind !== 1) continue;
      movers++;
      expect(r.amp).toBeGreaterThanOrEqual(100);
      maxAmp = Math.max(maxAmp, r.amp);
    }
    expect(movers).toBeGreaterThan(0);
    expect(maxAmp).toBeGreaterThan(200);
  });

  test('placement draws every random value from the injected stream', () => {
    // Ring layout must be reproducible from the seed World passes in, so the
    // spawner cannot reach for the global Math.random anywhere.
    const plane = new Plane(flat);
    const a = new RingSpawner(flat, lcg(7));
    const b = new RingSpawner(flat, lcg(7));
    const seen = new Set<number>();
    for (let i = 0; i < 30; i++) {
      const r1 = blankRing();
      const r2 = blankRing();
      a.spawn(r1, plane);
      b.spawn(r2, plane);
      expect([r1.x, r1.z, r1.y, r1.kind, r1.amp, r1.spd, r1.ph, r1.nx, r1.nz]).toEqual([
        r2.x,
        r2.z,
        r2.y,
        r2.kind,
        r2.amp,
        r2.spd,
        r2.ph,
        r2.nx,
        r2.nz,
      ]);
      seen.add(r1.kind);
    }
    // A different stream must land elsewhere, otherwise equality proves nothing.
    const c = new RingSpawner(flat, lcg(99));
    const r3 = blankRing();
    const r4 = blankRing();
    a.spawn(r3, plane);
    c.spawn(r4, plane);
    expect(r3.x).not.toBe(r4.x);
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('ringKind', () => {
  test('one draw splits into the documented 15/12/9/64 mix', () => {
    // Kind 1 (moving hoop) 15%, kind 2 (small) 12%, kind 3 (tall) 9%, kind 0
    // (plain) 64%. The cut points are cumulative, which the old *_CHANCE names
    // hid: KIND2_CHANCE 0.27 was not a 27% chance but the end of kind 2's band.
    expect(ringKind(0)).toBe(1);
    expect(ringKind(0.1499)).toBe(1);
    expect(ringKind(0.15)).toBe(2);
    expect(ringKind(0.2699)).toBe(2);
    expect(ringKind(0.27)).toBe(3);
    expect(ringKind(0.3599)).toBe(3);
    expect(ringKind(0.36)).toBe(0);
    expect(ringKind(0.9999)).toBe(0);
    // A uniform sweep over [0,1) counts the mix exactly, with no RNG involved.
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 1000; i++) counts[ringKind(i / 1000)]++;
    expect(counts).toEqual([640, 150, 120, 90]);
  });
});
