import { describe, expect, test } from 'bun:test';
import type { Vec3 } from '../src/core/types.ts';
import {
  buildClouds,
  buildFogs,
  buildParticles,
  buildRainDecks,
  buildStormDecks,
} from '../src/render/mesh/sprites.ts';
import { ParticleSystem } from '../src/render/particles.ts';
import { allFinite, FakeCtx, makeWorld } from './renderhelpers.ts';

const cam: Vec3 = [0, 120, 0];

describe('weather deck sprites', () => {
  for (const [name, build] of [
    ['clouds', buildClouds],
    ['rainDecks', buildRainDecks],
    ['stormDecks', buildStormDecks],
    ['fogs', buildFogs],
  ] as const) {
    test(`${name} output is finite, stride-6 and deterministic`, () => {
      const ctx = new FakeCtx();
      const world = makeWorld(5);
      const d1 = new Float32Array(60000);
      const d2 = new Float32Array(60000);
      const s1 = build(ctx, world, cam, d1, 0);
      const s2 = build(ctx, world, cam, d2, 0);
      expect(s1).toBe(s2);
      expect(s1 % 6).toBe(0);
      expect(allFinite(d1, s1)).toBe(true);
    });
  }
});

describe('buildParticles', () => {
  const camP: Vec3 = [0, 100, -500];

  test('splits puffs and fire into separate stride-6 batches', () => {
    const ctx = new FakeCtx();
    const ps = new ParticleSystem();
    ps.explode(0, 100, 0);
    ps.update(0.6);
    const d = new Float32Array(20000);
    const s1 = buildParticles(ctx, ps.parts, camP, d, 0, 0);
    expect(s1).toBeGreaterThan(0);
    expect(s1 % 6).toBe(0);
    const s2 = buildParticles(ctx, ps.parts, camP, d, s1, 1);
    expect(s2).toBeGreaterThan(s1);
    expect(s2 % 6).toBe(0);
    expect(allFinite(d, s2)).toBe(true);
  });

  test('same particle list yields identical output', () => {
    const ctx = new FakeCtx();
    const ps = new ParticleSystem();
    ps.splash(0, 0, 0);
    const d1 = new Float32Array(20000);
    const d2 = new Float32Array(20000);
    const s1 = buildParticles(ctx, ps.parts, camP, d1, 0, 0);
    const s2 = buildParticles(ctx, ps.parts, camP, d2, 0, 0);
    expect(s1).toBe(s2);
    for (let i = 0; i < s1; i++) expect(d1[i]).toBe(d2[i]);
  });

  test('particles behind the camera are culled', () => {
    const ctx = new FakeCtx();
    const ps = new ParticleSystem();
    ps.explode(0, 100, 0);
    const d = new Float32Array(20000);
    expect(buildParticles(ctx, ps.parts, [0, 100, 500], d, 0, 0)).toBe(0);
  });

  test('throws on sprite buffer overflow', () => {
    const ctx = new FakeCtx();
    const ps = new ParticleSystem();
    ps.explode(0, 100, 0);
    const d = new Float32Array(12);
    expect(() => buildParticles(ctx, ps.parts, camP, d, 0, 0)).toThrow('sprite buffer overflow');
  });
});
