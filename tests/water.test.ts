import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { BLOCK_IDX, BLOCK_VERTS, buildWater, WaterCache } from '../src/render/water.ts';
import { allVisiblePlanes, makeWorld } from './renderhelpers.ts';

const BVIS_1X = 36;

function setup(): { world: ReturnType<typeof makeWorld>; plane: Plane } {
  const plane = new Plane(() => -10);
  plane.x = 0;
  plane.z = 0;
  return { world: makeWorld(1), plane };
}

describe('buildWater', () => {
  test('flat build blits whole blocks with depth and shadow channels', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const d = new Float32Array(BVIS_1X * BLOCK_VERTS * 7);
    const idx = new Uint16Array(BVIS_1X * BLOCK_IDX);
    const [o, k] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      true,
      allVisiblePlanes(),
      cache,
      d,
      0,
      idx,
      0,
    );
    expect(o).toBe(BVIS_1X * BLOCK_VERTS * 7);
    expect(k).toBe(BVIS_1X * BLOCK_IDX);
    expect(d[0]).toBe(-6000);
    expect(d[1]).toBe(0);
    expect(d[2]).toBe(-6000);
    expect(d[3]).toBe(0.25);
    for (let v = 0; v < o / 7; v++) {
      expect(d[v * 7 + 6]).toBeGreaterThanOrEqual(0.72);
      expect(d[v * 7 + 6]).toBeLessThanOrEqual(1);
    }
    for (let i = 0; i < k; i++) expect(idx[i]).toBeLessThan(o / 7);
    for (let v = 0; v < o / 7; v++) expect(d[v * 7 + 1]).toBe(0);
  });

  test('dry land clamps depth to zero', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const d = new Float32Array(BVIS_1X * BLOCK_VERTS * 7);
    const idx = new Uint16Array(BVIS_1X * BLOCK_IDX);
    buildWater(world, plane, () => 5, 0, 6000, true, allVisiblePlanes(), cache, d, 0, idx, 0);
    for (let v = 0; v < BVIS_1X * BLOCK_VERTS; v++) expect(d[v * 7 + 3]).toBe(0);
  });

  test('blocks snap to the 2000 m lattice around the plane position', () => {
    const { world, plane } = setup();
    plane.x = 5000;
    plane.z = -1000;
    const cache = new WaterCache();
    const blocks = 49;
    const d = new Float32Array(blocks * BLOCK_VERTS * 7);
    const idx = new Uint16Array(blocks * BLOCK_IDX);
    const [o, k] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      true,
      allVisiblePlanes(),
      cache,
      d,
      0,
      idx,
      0,
    );
    expect(o).toBe(blocks * BLOCK_VERTS * 7);
    expect(k).toBe(blocks * BLOCK_IDX);
    expect(d[0]).toBe(-2000);
    expect(d[2]).toBe(-8000);
  });

  test('high quality caps the lattice at 6000 m; far blocks become own flat quads', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const lat = 36;
    const flat = 108;
    const d = new Float32Array((lat * BLOCK_VERTS + flat * 4) * 7);
    const idx = new Uint16Array(lat * BLOCK_IDX + flat * 6);
    const [o, k] = buildWater(
      world,
      plane,
      () => -10,
      0,
      12000,
      true,
      allVisiblePlanes(),
      cache,
      d,
      0,
      idx,
      0,
    );
    expect(cache.size()).toBe(lat);
    expect(o).toBe((lat * BLOCK_VERTS + flat * 4) * 7);
    expect(k).toBe(lat * BLOCK_IDX + flat * 6);
    expect(d[0]).toBe(-12000);
    expect(d[2]).toBe(-12000);
    expect(d[3]).toBe(1);
    expect(d[6]).toBe(1);
    expect(idx.subarray(0, 6)).toEqual(new Uint16Array([0, 1, 2, 0, 2, 3]));
    for (let v = 0; v < 4; v++) expect(d[v * 7 + 1]).toBe(0);
    for (let i = 0; i < k; i++) expect(idx[i]).toBeLessThan(o / 7);
  });

  test('low quality gives every block its own flat quad', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const blocks = 36;
    const d = new Float32Array(blocks * 4 * 7);
    const idx = new Uint16Array(blocks * 6);
    const [o, k] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      false,
      allVisiblePlanes(),
      cache,
      d,
      0,
      idx,
      0,
    );
    expect(o).toBe(blocks * 4 * 7);
    expect(k).toBe(blocks * 6);
    expect(cache.size()).toBe(0);
    expect(d[0]).toBe(-6000);
    expect(d[2]).toBe(-6000);
    expect(d[3]).toBe(1);
    expect(d[6]).toBe(1);
    expect(idx.subarray(0, 6)).toEqual(new Uint16Array([0, 1, 2, 0, 2, 3]));
    expect(idx.subarray(k - 6)).toEqual(new Uint16Array([140, 141, 142, 140, 142, 143]));
  });

  test('low quality at 12000 m view is 144 quads', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const blocks = 144;
    const d = new Float32Array(blocks * 4 * 7);
    const idx = new Uint16Array(blocks * 6);
    const [o, k] = buildWater(
      world,
      plane,
      () => -10,
      0,
      12000,
      false,
      allVisiblePlanes(),
      cache,
      d,
      0,
      idx,
      0,
    );
    expect(o).toBe(blocks * 4 * 7);
    expect(k).toBe(blocks * 6);
    expect(cache.size()).toBe(0);
    expect(d[0]).toBe(-12000);
  });

  test('frustum culling skips whole blocks and keeps multiples of six', () => {
    const { world, plane } = setup();
    const pl = allVisiblePlanes();
    pl[0] = 1;
    pl[3] = 0;
    const cache = new WaterCache();
    const d = new Float32Array(BVIS_1X * BLOCK_VERTS * 7);
    const idx = new Uint16Array(BVIS_1X * BLOCK_IDX);
    const [, k] = buildWater(world, plane, () => -10, 0, 6000, true, pl, cache, d, 0, idx, 0);
    expect(k).toBe(18 * BLOCK_IDX + 6 * 8 * 6);
    expect(k).toBeLessThan(BVIS_1X * BLOCK_IDX);
    expect(k % 6).toBe(0);
  });

  test('throws on index buffer overflow', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const d = new Float32Array(BVIS_1X * BLOCK_VERTS * 7);
    const idx = new Uint16Array(10);
    expect(() =>
      buildWater(world, plane, () => -10, 0, 6000, true, allVisiblePlanes(), cache, d, 0, idx, 0),
    ).toThrow('index buffer overflow');
  });

  test('throws when a second pass would exceed 16-bit indices', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const o0 = 65530 * 7;
    const d = new Float32Array(o0 + BLOCK_VERTS * 7);
    const idx = new Uint16Array(BLOCK_IDX);
    expect(() =>
      buildWater(world, plane, () => -10, 0, 6000, true, allVisiblePlanes(), cache, d, o0, idx, 0),
    ).toThrow('water exceeds 16-bit index range');
  });
});

describe('WaterCache', () => {
  test('ensure returns the same cached block regardless of the height fn', () => {
    const { world } = setup();
    const cache = new WaterCache();
    const b1 = cache.ensure(0, 0, () => -10, world);
    const b2 = cache.ensure(0, 0, () => 123, world);
    expect(b2).toBe(b1);
    expect(cache.size()).toBe(1);
  });

  test('checkGen clears the cache on terrain reseed', () => {
    const { world } = setup();
    const cache = new WaterCache();
    cache.checkGen(5);
    cache.ensure(0, 0, () => -10, world);
    cache.ensure(1, 1, () => -10, world);
    expect(cache.size()).toBe(2);
    cache.checkGen(6);
    expect(cache.size()).toBe(0);
  });

  test('repeat builds reuse blocks and emit identical indices', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const n = BVIS_1X * BLOCK_VERTS * 7;
    const d1 = new Float32Array(n);
    const d2 = new Float32Array(n);
    const i1 = new Uint16Array(BVIS_1X * BLOCK_IDX);
    const i2 = new Uint16Array(BVIS_1X * BLOCK_IDX);
    const [o1, k1] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      true,
      allVisiblePlanes(),
      cache,
      d1,
      0,
      i1,
      0,
    );
    const sizeAfter1 = cache.size();
    const [o2, k2] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      true,
      allVisiblePlanes(),
      cache,
      d2,
      0,
      i2,
      0,
    );
    expect(o2).toBe(o1);
    expect(k2).toBe(k1);
    expect(cache.size()).toBe(sizeAfter1);
    expect(i2.subarray(0, k2)).toEqual(i1.subarray(0, k1));
    for (let v = 0; v < o1 / 7; v++) {
      expect(d2[v * 7]).toBe(d1[v * 7]);
      expect(d2[v * 7 + 3]).toBe(d1[v * 7 + 3]);
    }
  });

  test('cache stays bounded: blocks left behind are evicted, not kept', () => {
    const { world, plane } = setup();
    const cache = new WaterCache();
    const n = BVIS_1X * BLOCK_VERTS * 7;
    const d = new Float32Array(n);
    const idx = new Uint16Array(BVIS_1X * BLOCK_IDX);
    const [o1, k1] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      true,
      allVisiblePlanes(),
      cache,
      d,
      0,
      idx,
      0,
    );
    const sizeHere = cache.size();
    plane.x = 1_000_000;
    const d2 = new Float32Array(n);
    const i2 = new Uint16Array(BVIS_1X * BLOCK_IDX);
    const [o2, k2] = buildWater(
      world,
      plane,
      () => -10,
      0,
      6000,
      true,
      allVisiblePlanes(),
      cache,
      d2,
      0,
      i2,
      0,
    );
    expect(cache.size()).toBe(sizeHere);
    expect(o2).toBe(o1);
    expect(k2).toBe(k1);
    expect(i2.subarray(0, k2)).toEqual(idx.subarray(0, k1));
  });

  test('refreshShadow patches vertex alpha into the shadow range', () => {
    const { world } = setup();
    const cache = new WaterCache();
    const blk = cache.ensure(0, 0, () => -10, world);
    cache.refreshShadow(world);
    for (let v = 0; v < BLOCK_VERTS; v++) {
      expect(blk.verts[v * 7 + 6]).toBeGreaterThanOrEqual(0.72);
      expect(blk.verts[v * 7 + 6]).toBeLessThanOrEqual(1);
    }
  });
});
