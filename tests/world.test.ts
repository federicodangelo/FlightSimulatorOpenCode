import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import type { Ring } from '../src/core/types.ts';
import { World } from '../src/core/world.ts';

const flat = () => 0;
const terrain = () => new TerrainFieldFbm(() => 0.5);

function makeRing(over: Partial<Ring> = {}): Ring {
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

function farRing(): Ring {
  return makeRing({ x: 90000, y: 500, z: 90000 });
}

describe('World constructor', () => {
  test('starts with ten rings above ground clearance', () => {
    const world = new World(new Plane(flat), terrain());
    expect(world.rings.length).toBe(10);
    for (const r of world.rings) {
      expect(r.y).toBeGreaterThanOrEqual(200);
      expect(r.flash).toBe(0);
    }
  });

  test('ringless worlds start empty', () => {
    const world = new World(new Plane(flat), terrain(), Math.random, false);
    expect(world.rings.length).toBe(0);
    expect(world.ringsEnabled).toBe(false);
  });
});

describe('World.update', () => {
  test('crossing a ring scores, flashes and respawns it', () => {
    const plane = new Plane(flat);
    plane.F = [0, 0, 1];
    plane.v = 70;
    const world = new World(plane, terrain());
    for (let i = 1; i < world.rings.length; i++) world.rings[i] = farRing();
    const target = makeRing({ x: 0, y: plane.y, z: -15 });
    world.rings[0] = target;
    const before = { x: target.x, z: target.z };
    const pts = world.update(0.5, plane);
    expect(pts).toBe(1);
    expect(world.rings[0].x).not.toBe(before.x);
    expect(world.rings[0].z).not.toBe(before.z);
    expect(world.rings[0].flash).toBe(0);
  });

  test('flying away from a ring scores nothing', () => {
    const plane = new Plane(flat);
    plane.F = [0, 0, -1];
    plane.v = 70;
    plane.vx = 0;
    plane.vy = 0;
    plane.vz = -70;
    const world = new World(plane, terrain());
    for (let i = 1; i < world.rings.length; i++) world.rings[i] = farRing();
    world.rings[0] = makeRing({ x: 0, y: plane.y, z: -15 });
    expect(world.update(0.5, plane)).toBe(0);
  });

  test('bobbing rings move with time', () => {
    const plane = new Plane(flat);
    const world = new World(plane, terrain());
    const bobber = makeRing({ x: 50000, z: 0, baseY: 500, amp: 100, spd: 1, ph: 0 });
    bobber.y = 500;
    world.rings[0] = bobber;
    world.update(0.1, plane);
    expect(world.rings[0].y).toBeCloseTo(500 + Math.sin(0.1) * 100, 6);
  });

  test('flash counts down over time', () => {
    const plane = new Plane(flat);
    const world = new World(plane, terrain());
    const r = makeRing({ x: 50000, z: 0, flash: 1.5 });
    world.rings[0] = r;
    world.update(1, plane);
    expect(world.rings[0].flash).toBeCloseTo(0.5, 6);
  });

  test('ringless worlds update weather but score nothing', () => {
    const plane = new Plane(flat);
    const world = new World(plane, terrain(), Math.random, false);
    const t0 = world.t;
    expect(world.update(0.5, plane)).toBe(0);
    expect(world.t).toBeGreaterThan(t0);
  });
});
