import { describe, expect, test } from 'bun:test';
import { RIDE_H } from '../src/core/ground.ts';
import { TerrainField } from '../src/core/noise.ts';
import { Simulation } from '../src/core/sim.ts';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSim(seed = 11): Simulation {
  return new Simulation(new TerrainField(seeded(seed)));
}

function parkFar(sim: Simulation): void {
  for (const r of sim.world.rings) {
    r.x = 90000;
    r.y = 500;
    r.z = 90000;
    r.nx = 0;
    r.nz = 1;
    r.r = 70;
    r.flash = 0;
    r.amp = 0;
    r.baseY = 500;
  }
}

function calm(sim: Simulation): void {
  sim.world.weather.windSpd = 0;
  sim.world.weather.storms = [];
}

function airborne(sim: Simulation): void {
  sim.ground.phase = 'airborne';
  sim.landed = false;
}

function angleDiff(a: number, b: number): number {
  return Math.abs(((a - b + Math.PI) % (Math.PI * 2)) - Math.PI);
}

describe('Simulation headless loop', () => {
  test('start places the plane on the first runway', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    const a = sim.terrain.airports[0];
    expect(a).toBeDefined();
    expect(sim.landed).toBe(true);
    expect(sim.ground.phase).toBe('onGround');
    expect(sim.plane.y).toBeCloseTo(a.padH + RIDE_H, 6);
  });

  test('a parked plane stays on the ground without crashing', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    parkFar(sim);
    calm(sim);
    for (let i = 0; i < 120; i++) sim.step(1 / 60, {});
    const evs = sim.drainEvents();
    expect(sim.ground.phase).toBe('onGround');
    expect(sim.crashed).toBe(false);
    expect(sim.plane.v).toBeLessThan(20);
    expect(evs.some((e) => e.type === 'crash')).toBe(false);
  });

  test('spawned plane keeps its runway attitude without input', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    parkFar(sim);
    sim.world.weather.windSpd = 10;
    sim.world.weather.windDir = Math.PI / 2;
    sim.world.weather.storms = [];
    const p = sim.plane;
    const yaw0 = p.yaw;
    for (let i = 0; i < 600; i++) sim.step(1 / 60, {});
    expect(sim.ground.phase).toBe('onGround');
    expect(Math.abs(p.roll)).toBeLessThan(0.05);
    expect(Math.abs(p.pitch)).toBeLessThan(0.05);
    expect(angleDiff(p.yaw, yaw0)).toBeLessThan(0.05);
    expect(p.y).toBeCloseTo(p.groundHeight() + RIDE_H, 1);
  });

  test('a hard off-runway impact crashes and respawns in free mode', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    const a = sim.terrain.airports[0];
    sim.plane.place(a.x + 2500, 0, a.z + 2500, 0, 40, 0);
    sim.plane.y = sim.plane.groundHeight() + 0.5;
    sim.plane.vy = -8;
    airborne(sim);
    parkFar(sim);
    calm(sim);
    sim.step(1 / 60, {});
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'crash')).toBe(true);
    expect(sim.crashed).toBe(false);
    expect(sim.landed).toBe(true);
    expect(sim.ground.phase).toBe('onGround');
  });

  test('a gentle on-runway touchdown scores and emits touchdown', () => {
    const sim = makeSim();
    sim.start('landing', seeded(3));
    const a = sim.terrain.airports[0];
    sim.plane.place(a.x, a.padH + 0.5, a.z, a.hdg, 60, 0.2);
    sim.plane.vy = -1;
    airborne(sim);
    parkFar(sim);
    calm(sim);
    sim.step(1 / 60, {});
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'touchdown')).toBe(true);
    expect(sim.landings).toBe(1);
    expect(sim.scoring.score).toBeGreaterThan(0);
    expect(sim.landed).toBe(true);
  });

  test('a firm touchdown bounces instead of landing', () => {
    const sim = makeSim();
    sim.start('landing', seeded(3));
    const a = sim.terrain.airports[0];
    sim.plane.place(a.x, a.padH + 0.5, a.z, a.hdg, 70, 0.2);
    sim.plane.vy = -3;
    airborne(sim);
    parkFar(sim);
    calm(sim);
    sim.step(1 / 60, {});
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'bounce')).toBe(true);
    expect(sim.ground.phase).toBe('airborne');
    expect(sim.plane.vy).toBeGreaterThan(0);
  });

  test('a stalled wing emits stallBeep', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    const p = sim.plane;
    p.place(p.x, p.groundHeight() + 300, p.z, 0, 10, 0);
    p.vy = -30;
    airborne(sim);
    parkFar(sim);
    calm(sim);
    sim.step(1 / 60, {});
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'stallBeep')).toBe(true);
  });

  test('crossing a ring scores and emits a ring event', () => {
    const sim = makeSim();
    sim.start('rings', seeded(3));
    parkFar(sim);
    const p = sim.plane;
    p.place(p.x, p.groundHeight() + 300, p.z, 0, 70, 0.9);
    airborne(sim);
    parkFar(sim);
    calm(sim);
    const r = sim.world.rings[0];
    r.x = p.x;
    r.y = p.y;
    r.z = p.z + 20;
    r.nx = 0;
    r.nz = 1;
    r.r = 70;
    r.flash = 0;
    r.amp = 0;
    r.baseY = p.y;
    sim.step(0.5, { throttleHold: 0.9 });
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'ring')).toBe(true);
    expect(sim.scoring.score).toBeGreaterThan(0);
  });

  test('passing an xc checkpoint emits checkpoint and extends the clock', () => {
    const sim = makeSim();
    sim.start('xc', seeded(3));
    const aps = sim.terrain.airports;
    expect(aps.length).toBeGreaterThan(1);
    const cp = aps[sim.xcLeg % aps.length];
    const p = sim.plane;
    p.place(cp.x, cp.padH + 300, cp.z, 0, 70, 0.9);
    airborne(sim);
    parkFar(sim);
    calm(sim);
    const before = sim.clock;
    sim.step(0.1, { throttleHold: 0.9 });
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'checkpoint')).toBe(true);
    expect(sim.xcLeg).toBe(2);
    expect(sim.clock).toBeGreaterThan(before - 0.1);
  });

  test('clock expiry emits finish and drains clear the queue', () => {
    const sim = makeSim();
    sim.start('rings', seeded(3));
    parkFar(sim);
    calm(sim);
    sim.clock = 0.01;
    sim.step(0.02, {});
    const first = sim.drainEvents();
    expect(first.some((e) => e.type === 'finish')).toBe(true);
    expect(sim.over).toBe(true);
    expect(sim.drainEvents().length).toBe(0);
  });
});
