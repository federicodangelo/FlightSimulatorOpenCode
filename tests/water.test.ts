import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { buildWater } from '../src/render/water.ts';
import { allFinite, allVisiblePlanes, FakeCtx, makeWorld } from './renderhelpers.ts';

const NX = 49;
const VERTS = NX * NX;
const K = (NX - 1) * (NX - 1) * 6;

function setup(): { ctx: FakeCtx; world: ReturnType<typeof makeWorld>; plane: Plane } {
  const plane = new Plane(() => -10);
  plane.x = 0;
  plane.z = 0;
  return { ctx: new FakeCtx(), world: makeWorld(1), plane };
}

describe('buildWater', () => {
  test('flat build emits the full grid with depth and shadow channels', () => {
    const { ctx, world, plane } = setup();
    const d = new Float32Array(VERTS * 7);
    const idx = new Uint16Array(K);
    const [o, k] = buildWater(ctx, world, plane, () => -10, 6000, allVisiblePlanes(), d, 0, idx, 0);
    expect(o).toBe(VERTS * 7);
    expect(k).toBe(K);
    expect(d[0]).toBe(-6000);
    expect(d[1]).toBe(0);
    expect(d[2]).toBe(-6000);
    expect(d[3]).toBe(0.25);
    expect(d[6]).toBeGreaterThanOrEqual(0.72);
    expect(d[6]).toBeLessThanOrEqual(1);
    for (let i = 0; i < k; i++) expect(idx[i]).toBeLessThan(VERTS);
    for (let v = 0; v < VERTS; v++) expect(d[v * 7 + 1]).toBe(0);
  });

  test('dry land clamps depth to zero', () => {
    const { ctx, world, plane } = setup();
    const d = new Float32Array(VERTS * 7);
    const idx = new Uint16Array(K);
    buildWater(ctx, world, plane, () => 5, 6000, allVisiblePlanes(), d, 0, idx, 0);
    for (let v = 0; v < VERTS; v++) expect(d[v * 7 + 3]).toBe(0);
  });

  test('grid stays 49 wide and follows the plane position', () => {
    const { ctx, world, plane } = setup();
    plane.x = 5000;
    plane.z = -1000;
    const d = new Float32Array(VERTS * 7);
    const idx = new Uint16Array(K);
    const [o, k] = buildWater(ctx, world, plane, () => -10, 6000, allVisiblePlanes(), d, 0, idx, 0);
    expect(o).toBe(VERTS * 7);
    expect(k).toBe(K);
    expect(d[0]).toBe(Math.floor((5000 - 6000) / 250) * 250);
    expect(allFinite(d, o)).toBe(true);
  });

  test('a 12000 m view distance widens the grid to 97', () => {
    const { ctx, world, plane } = setup();
    const n = 97;
    const v = n * n;
    const d = new Float32Array(v * 7);
    const idx = new Uint16Array((n - 1) * (n - 1) * 6);
    const [o, k] = buildWater(
      ctx,
      world,
      plane,
      () => -10,
      12000,
      allVisiblePlanes(),
      d,
      0,
      idx,
      0,
    );
    expect(o).toBe(v * 7);
    expect(k).toBe((n - 1) * (n - 1) * 6);
    expect(d[0]).toBe(-12000);
    for (let i = 0; i < k; i++) expect(idx[i]).toBeLessThan(v);
  });

  test('frustum culling drops quads but keeps multiples of six', () => {
    const { ctx, world, plane } = setup();
    const pl = allVisiblePlanes();
    pl[0] = 1;
    pl[1] = 0;
    pl[2] = 0;
    pl[3] = 0;
    const d = new Float32Array(VERTS * 7);
    const idx = new Uint16Array(K);
    const [, k] = buildWater(ctx, world, plane, () => -10, 6000, pl, d, 0, idx, 0);
    expect(k).toBeGreaterThan(0);
    expect(k).toBeLessThan(K);
    expect(k % 6).toBe(0);
  });

  test('throws on index buffer overflow', () => {
    const { ctx, world, plane } = setup();
    const d = new Float32Array(VERTS * 7);
    const idx = new Uint16Array(10);
    expect(() =>
      buildWater(ctx, world, plane, () => -10, 6000, allVisiblePlanes(), d, 0, idx, 0),
    ).toThrow('index buffer overflow');
  });

  test('throws when a second pass would exceed 16-bit indices', () => {
    const { ctx, world, plane } = setup();
    const o0 = 65530 * 7;
    const d = new Float32Array(o0 + VERTS * 7);
    const idx = new Uint16Array(K);
    expect(() =>
      buildWater(ctx, world, plane, () => -10, 6000, allVisiblePlanes(), d, o0, idx, 0),
    ).toThrow('water exceeds 16-bit index range');
  });
});
