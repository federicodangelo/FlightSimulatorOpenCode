import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { RingSpawner } from '../src/core/spawn.ts';
import type { Ring } from '../src/core/types.ts';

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
    const spawner = new RingSpawner(flat);
    const plane = new Plane(flat);
    for (let i = 0; i < 60; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.y).toBeGreaterThanOrEqual(200);
    }
  });

  test('elevated terrain lifts rings', () => {
    const spawner = new RingSpawner(() => 800);
    const plane = new Plane(flat);
    for (let i = 0; i < 30; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.y).toBeGreaterThanOrEqual(1000);
    }
  });

  test('radius matches kind', () => {
    const spawner = new RingSpawner(flat);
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
    const spawner = new RingSpawner(flat);
    const plane = new Plane(flat);
    for (let i = 0; i < 30; i++) {
      const r = blankRing();
      spawner.spawn(r, plane);
      expect(r.flash).toBe(0);
    }
  });

  test('bobbing metadata is well formed', () => {
    const spawner = new RingSpawner(flat);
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
    const spawner = new RingSpawner(flat);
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
    const spawner = new RingSpawner(() => ground);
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
    const spawner = new RingSpawner(flat);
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
});
