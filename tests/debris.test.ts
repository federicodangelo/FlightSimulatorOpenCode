import { describe, expect, test } from 'bun:test';
import { DebrisSystem, SHARD_COUNT } from '../src/render/debris.ts';

describe('DebrisSystem', () => {
  test('burst emits SHARD_COUNT shards', () => {
    const ds = new DebrisSystem();
    ds.burst(0, 100, 0, 40, -5, 10);
    expect(ds.list.length).toBe(SHARD_COUNT);
  });

  test('shards inherit a fraction of impact velocity plus an upward kick', () => {
    const ds = new DebrisSystem();
    ds.burst(0, 100, 0, 50, 0, 0);
    const vxs = ds.list.map((s) => s.vx);
    expect(vxs.some((v) => v > 0)).toBe(true);
    expect(ds.list.every((s) => s.vy > 0)).toBe(true);
  });

  test('list is capped and oldest shards are dropped', () => {
    const ds = new DebrisSystem();
    for (let i = 0; i < 5; i++) ds.burst(0, 100, 0, 0, 0, 0);
    expect(ds.list.length).toBeLessThanOrEqual(80);
  });

  test('shards fall, come to rest on the ground and stop moving', () => {
    const ds = new DebrisSystem();
    ds.burst(0, 30, 0, 10, 0, 0);
    for (let i = 0; i < 300; i++) ds.update(1 / 30, () => 0);
    expect(ds.list.length).toBeGreaterThan(0);
    for (const s of ds.list) {
      expect(s.grounded).toBe(true);
      expect(s.vy).toBe(0);
      expect(s.y).toBeCloseTo(0.12, 6);
    }
  });

  test('shards never sink below ground level', () => {
    const ds = new DebrisSystem();
    ds.burst(0, 20, 0, 5, -2, 5);
    const ground = (x: number, z: number): number =>
      5 * Math.sin(x * 0.01) + 3 * Math.cos(z * 0.01);
    for (let i = 0; i < 250; i++) {
      ds.update(1 / 30, ground);
      for (const s of ds.list) {
        if (!s.grounded) expect(s.y).toBeGreaterThanOrEqual(ground(s.x, s.z) - 2);
      }
    }
  });

  test('shards expire after their lifetime runs out', () => {
    const ds = new DebrisSystem();
    ds.burst(0, 50, 0, 0, 0, 0);
    for (let i = 0; i < 13 * 30 + 1; i++) ds.update(1 / 30, () => 0);
    expect(ds.list.length).toBe(0);
  });

  test('grounded shards stop moving even as time passes', () => {
    const ds = new DebrisSystem();
    ds.burst(0, 5, 0, 0, 0, 0);
    for (let i = 0; i < 300; i++) ds.update(1 / 30, () => 0);
    expect(ds.list.length).toBeGreaterThan(0);
    const snap = ds.list.map((s) => [s.x, s.y, s.z]);
    for (const s of ds.list) expect(s.grounded).toBe(true);
    for (let i = 0; i < 60; i++) ds.update(1 / 30, () => 0);
    expect(ds.list.length).toBeLessThanOrEqual(snap.length);
    const before = new Set(snap.map((p) => `${p[0]}|${p[1]}|${p[2]}`));
    for (const s of ds.list) {
      expect(s.grounded).toBe(true);
      expect(before.has(`${s.x}|${s.y}|${s.z}`)).toBe(true);
    }
  });
});
