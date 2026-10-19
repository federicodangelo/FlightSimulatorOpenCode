import { describe, expect, test } from 'bun:test';
import { ParticleSystem } from '../src/render/particles.ts';

describe('ParticleSystem', () => {
  test('emit stores particle with life equal to max', () => {
    const ps = new ParticleSystem();
    ps.emit(1, 2, 3, 0, 0, 0, 1.5, 4, 0);
    expect(ps.parts.length).toBe(1);
    expect(ps.parts[0].max).toBe(1.5);
    expect(ps.parts[0].life).toBe(1.5);
  });

  test('explode emits 34 particles, 14 fire and 20 puff', () => {
    const ps = new ParticleSystem();
    ps.explode(0, 100, 0);
    expect(ps.parts.length).toBe(34);
    const fire = ps.parts.filter((p) => p.kind === 1).length;
    expect(fire).toBe(14);
  });

  test('splash emits 26 random plus 10 deterministic ring particles', () => {
    const ps = new ParticleSystem();
    ps.splash(10, 0, 20);
    expect(ps.parts.length).toBe(36);
    const ring = ps.parts.slice(26);
    expect(ring.every((p) => p.life === 1.2 && p.r === 10 && p.kind === 0)).toBe(true);
    for (let i = 0; i < 10; i++) {
      const p = ring[i];
      const dist = Math.hypot(p.x - 10, p.z - 20);
      expect(dist).toBeCloseTo(6, 6);
    }
  });

  test('particles are removed when life runs out', () => {
    const ps = new ParticleSystem();
    ps.emit(0, 0, 0, 0, 0, 0, 1, 3, 0);
    ps.update(0.5);
    expect(ps.parts.length).toBe(1);
    expect(ps.parts[0].life).toBeCloseTo(0.5, 6);
    ps.update(0.5);
    expect(ps.parts.length).toBe(0);
  });

  test('wind offsets position while drag damps velocity', () => {
    const ps = new ParticleSystem();
    ps.emit(0, 10, 0, 10, 0, 0, 5, 2, 1);
    ps.update(0.5, [4, -2]);
    const p = ps.parts[0];
    expect(p.x).toBeCloseTo(7, 6);
    expect(p.vx).toBeCloseTo(4.5, 6);
  });

  test('kind 0 puff particles gain upward buoyancy, fire does not', () => {
    const ps = new ParticleSystem();
    ps.emit(0, 0, 0, 0, 0, 0, 5, 2, 0);
    ps.emit(0, 0, 0, 0, 0, 0, 5, 2, 1);
    ps.update(0.1);
    const [puff, fire] = ps.parts;
    expect(puff.vy).toBeGreaterThan(fire.vy);
  });

  test('update caps the pool at 400 particles', () => {
    const ps = new ParticleSystem();
    for (let i = 0; i < 500; i++) ps.emit(0, 0, 0, 0, 0, 0, 10, 1, 0);
    ps.update(0.01);
    expect(ps.parts.length).toBe(400);
  });

  test('clear empties the pool', () => {
    const ps = new ParticleSystem();
    ps.explode(0, 0, 0);
    ps.clear();
    expect(ps.parts.length).toBe(0);
  });
});
