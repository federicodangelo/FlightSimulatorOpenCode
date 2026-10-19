import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import type { Vec3 } from '../src/core/types.ts';
import { DebrisSystem } from '../src/render/debris.ts';
import { Env } from '../src/render/env.ts';
import { buildAirports, buildRunwayLights } from '../src/render/mesh/airport.ts';
import { buildBirds } from '../src/render/mesh/birds.ts';
import { buildCockpit } from '../src/render/mesh/cockpit.ts';
import { buildDebris } from '../src/render/mesh/debris.ts';
import {
  buildPlane,
  buildPropBlades,
  buildPropDisc,
  buildShadow,
  makePlaneMesh,
} from '../src/render/mesh/plane-mesh.ts';
import { buildRain } from '../src/render/mesh/rain.ts';
import { buildRings } from '../src/render/mesh/rings.ts';
import { buildTrees } from '../src/render/mesh/terrain.ts';
import { allFinite, FakeCtx, flat, lcg, makeWorld } from './renderhelpers.ts';

describe('makePlaneMesh', () => {
  test('yields triangles with finite data and unit normals', () => {
    const tris = makePlaneMesh();
    expect(tris.length).toBeGreaterThan(0);
    for (const t of tris) {
      expect(t.v.length).toBe(3);
      expect(t.glass === true || t.glass === false).toBe(true);
      const n = Math.hypot(t.n[0], t.n[1], t.n[2]);
      expect(n).toBeCloseTo(1, 6);
      for (const p of t.v) for (const c of p) expect(Number.isFinite(c)).toBe(true);
      for (const c of t.c) expect(Number.isFinite(c)).toBe(true);
    }
  });
});

describe('buildPlane', () => {
  test('is deterministic and writes finite interleaved verts', () => {
    const ctx = new FakeCtx();
    const plane = new Plane(flat);
    const mesh = makePlaneMesh();
    const d1 = new Float32Array(50000);
    const d2 = new Float32Array(50000);
    const o1 = buildPlane(ctx, plane, mesh, d1, 0);
    const o2 = buildPlane(ctx, plane, mesh, d2, 0);
    expect(o1).toBe(o2);
    expect(o1 % 7).toBe(0);
    expect(allFinite(d1, o1)).toBe(true);
    for (let i = 0; i < o1; i++) expect(d1[i]).toBe(d2[i]);
  });

  test('places verts around the plane world position', () => {
    const ctx = new FakeCtx();
    const plane = new Plane(flat);
    plane.x = 1000;
    plane.y = 200;
    plane.z = -3000;
    const d = new Float32Array(50000);
    const o = buildPlane(ctx, plane, makePlaneMesh(), d, 0);
    let minx = Infinity;
    let maxx = -Infinity;
    for (let i = 0; i < o; i += 7) {
      minx = Math.min(minx, d[i]);
      maxx = Math.max(maxx, d[i]);
    }
    expect(minx).toBeGreaterThan(plane.x - 20);
    expect(maxx).toBeLessThan(plane.x + 20);
  });
});

describe('plane helpers', () => {
  test('prop disc and blades emit finite geometry', () => {
    const ctx = new FakeCtx();
    const plane = new Plane(flat);
    const d = new Float32Array(50000);
    const o1 = buildPropDisc(ctx, plane, d, 0);
    expect(o1).toBeGreaterThan(0);
    const o2 = buildPropBlades(ctx, plane, d, o1);
    expect(o2).toBeGreaterThan(o1);
    expect(allFinite(d, o2)).toBe(true);
  });

  test('shadow renders near the ground and fades at altitude', () => {
    const ctx = new FakeCtx();
    const plane = new Plane(flat);
    plane.y = 5;
    const d = new Float32Array(50000);
    const near = buildShadow(ctx, plane, d, 0);
    expect(near).toBeGreaterThan(0);
    plane.y = 100000;
    expect(buildShadow(ctx, plane, d, near)).toBe(near);
  });

  test('cockpit frame is deterministic', () => {
    const ctx = new FakeCtx();
    const plane = new Plane(flat);
    const d1 = new Float32Array(50000);
    const d2 = new Float32Array(50000);
    const o1 = buildCockpit(ctx, plane, d1, 0);
    const o2 = buildCockpit(ctx, plane, d2, 0);
    expect(o1).toBeGreaterThan(0);
    expect(o1).toBe(o2);
    expect(allFinite(d1, o1)).toBe(true);
  });
});

describe('buildDebris', () => {
  test('turns shards into geometry deterministically', () => {
    const ctx = new FakeCtx();
    const ds = new DebrisSystem();
    ds.burst(0, 50, 0, 20, -3, 5);
    const d1 = new Float32Array(50000);
    const d2 = new Float32Array(50000);
    const o1 = buildDebris(ctx, ds.list, d1, 0);
    const o2 = buildDebris(ctx, ds.list, d2, 0);
    expect(o1).toBeGreaterThan(0);
    expect(o1).toBe(o2);
    expect(allFinite(d1, o1)).toBe(true);
  });
});

describe('buildTrees', () => {
  test('tree output is deterministic for a seeded terrain', () => {
    const ctx = new FakeCtx();
    const terrain = new TerrainFieldFbm(lcg(3));
    const plane = new Plane((x, z) => terrain.height(x, z));
    const cam: Vec3 = [plane.x, plane.y, plane.z];
    const d1 = new Float32Array(150000);
    const d2 = new Float32Array(150000);
    const o1 = buildTrees(ctx, plane, cam, terrain, d1, 0);
    const o2 = buildTrees(ctx, plane, cam, terrain, d2, 0);
    expect(o1 % 7).toBe(0);
    expect(o1).toBe(o2);
    expect(allFinite(d1, o1)).toBe(true);
  });
});

describe('buildAirports', () => {
  test('renders an airport near the camera and skips distant ones', () => {
    const ctx = new FakeCtx();
    const terrain = new TerrainFieldFbm(lcg(4));
    expect(terrain.airports.length).toBeGreaterThan(0);
    const ap = terrain.airports[0];
    const cam: Vec3 = [ap.x, 0, ap.z];
    const d = new Float32Array(150000);
    const o = buildAirports(ctx, terrain, cam, d, 0);
    expect(o).toBeGreaterThan(0);
    expect(o % 7).toBe(0);
    expect(allFinite(d, o)).toBe(true);
    const far: Vec3 = [ap.x + 900000, 0, ap.z];
    expect(buildAirports(ctx, terrain, far, d, 7)).toBe(7);
  });
});

describe('buildRunwayLights', () => {
  test('only emits sprites in dark palettes', () => {
    const terrain = new TerrainFieldFbm(lcg(4));
    const ap = terrain.airports[0];
    const cam: Vec3 = [ap.x, 0, ap.z];
    const d = new Float32Array(50000);
    const dayCtx = new FakeCtx();
    expect(buildRunwayLights(dayCtx, terrain, cam, d, 3, 10)).toBe(3);
    const duskCtx = new FakeCtx();
    duskCtx.env.setTod(2);
    const o = buildRunwayLights(duskCtx, terrain, cam, d, 3, 10);
    expect(o).toBeGreaterThan(3);
    expect((o - 3) % 7).toBe(0);
  });
});

describe('buildRings', () => {
  test('renders nearby rings, skips far ones and respects ringsEnabled', () => {
    const ctx = new FakeCtx();
    const world = makeWorld(4);
    for (const r of world.rings) {
      r.x = 99999;
      r.y = 300;
      r.z = 99999;
    }
    const cam: Vec3 = [0, 50, 0];
    const d = new Float32Array(50000);
    expect(buildRings(ctx, world, cam, 0, d, 9, false)).toBe(9);
    world.rings[0].x = 0;
    world.rings[0].z = 0;
    const o = buildRings(ctx, world, cam, 0, d, 9, false);
    expect(o).toBeGreaterThan(9);
    expect(allFinite(d, o)).toBe(true);
    const glow = buildRings(ctx, world, cam, 0, d, 9, true);
    expect(glow).toBeGreaterThan(9);
    const off = makeWorld(4, false);
    expect(off.rings.length).toBe(0);
    expect(buildRings(ctx, off, cam, 0, d, 9, true)).toBe(9);
  });
});

describe('buildBirds and buildRain', () => {
  test('bird sprites are finite and deterministic', () => {
    const ctx = new FakeCtx();
    const world = makeWorld(2);
    const plane = new Plane(flat);
    const d1 = new Float32Array(100000);
    const d2 = new Float32Array(100000);
    const o1 = buildBirds(ctx, world, plane, 10, d1, 0);
    const o2 = buildBirds(ctx, world, plane, 10, d2, 0);
    expect(o1).toBe(o2);
    expect(o1 % 7).toBe(0);
    expect(allFinite(d1, o1)).toBe(true);
  });

  test('rain geometry is stable and finite for a seeded world', () => {
    const ctx = new FakeCtx();
    const world = makeWorld(3);
    const plane = new Plane(flat);
    const d1 = new Float32Array(100000);
    const d2 = new Float32Array(100000);
    const o1 = buildRain(ctx, world, plane, d1, 0);
    const o2 = buildRain(ctx, world, plane, d2, 0);
    expect(o1).toBe(o2);
    expect(allFinite(d1, o1)).toBe(true);
  });
});

describe('Env interplay', () => {
  test('fresh FakeCtx uses the Day palette', () => {
    const ctx = new FakeCtx();
    expect(ctx.env.AMB).toBe(new Env(0).AMB);
  });
});
