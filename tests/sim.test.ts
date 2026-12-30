import { describe, expect, test } from 'bun:test';
import { LIFTOFF, RIDE_H } from '../src/core/ground.ts';
import { Simulation } from '../src/core/sim.ts';
import { TerrainField, TerrainFieldFbm, type TerrainState } from '../src/core/terrain.ts';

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
  return new Simulation(new TerrainFieldFbm(seeded(seed)));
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
  sim.world.weather.fieldEnabled = false;
  sim.world.weather.windSpd = 0;
  sim.world.weather.stormDrops = [];
}

function airborne(sim: Simulation): void {
  sim.ground.phase = 'airborne';
  sim.landed = false;
}

function angleDiff(a: number, b: number): number {
  return Math.abs(((a - b + Math.PI) % (Math.PI * 2)) - Math.PI);
}

function flatAirport() {
  return {
    x: 0,
    z: 0,
    hdg: 0,
    len: 1000,
    wid: 40,
    padR: 650,
    padH: 0,
    code: 'FLAT',
    numA: '09',
    numB: '27',
  };
}

class FlatTerrain extends TerrainField {
  constructor() {
    super();
    this.airports = [flatAirport()];
  }

  heightRaw(): number {
    return 0;
  }

  height(): number {
    return 0;
  }

  reseed(): void {
    this.airports = [flatAirport()];
  }

  treeSeed(): number {
    return 0;
  }

  bakeState(): TerrainState {
    return { gen: this.gen, seed: 0, hscale: 1, treeSeed: 0, airports: this.airports };
  }
}

function flatSim(): Simulation {
  const sim = new Simulation(new FlatTerrain());
  sim.mode = 'free';
  sim.spawnPlane();
  parkFar(sim);
  calm(sim);
  return sim;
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

  test('non-ring modes start without rings', () => {
    for (const mode of ['free', 'landing', 'xc'] as const) {
      const sim = makeSim();
      sim.start(mode, seeded(3));
      expect(sim.world.rings.length).toBe(0);
      expect(sim.world.ringsEnabled).toBe(false);
    }
  });

  test('ring mode starts with rings', () => {
    const sim = makeSim();
    sim.start('rings', seeded(3));
    expect(sim.world.rings.length).toBe(10);
    expect(sim.world.ringsEnabled).toBe(true);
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
    sim.world.weather.fieldEnabled = false;
    sim.world.weather.windSpd = 10;
    sim.world.weather.windDir = Math.PI / 2;
    sim.world.weather.stormDrops = [];
    const p = sim.plane;
    const yaw0 = p.yaw;
    for (let i = 0; i < 600; i++) sim.step(1 / 60, {});
    expect(sim.ground.phase).toBe('onGround');
    expect(Math.abs(p.roll)).toBeLessThan(0.05);
    expect(Math.abs(p.pitch)).toBeLessThan(0.05);
    expect(angleDiff(p.yaw, yaw0)).toBeLessThan(0.05);
    expect(p.y).toBeCloseTo(p.groundHeight() + RIDE_H, 1);
  });

  test('full throttle takeoff on flat terrain lifts off', () => {
    const sim = flatSim();
    const p = sim.plane;
    let lifted = false;
    for (let i = 0; i < 900; i++) {
      sim.step(1 / 60, { throttleHold: 1, pitch: p.v > 45 ? 0.6 : 0 });
      if (sim.ground.phase === 'airborne') {
        lifted = true;
        break;
      }
    }
    const evs = sim.drainEvents();
    expect(lifted).toBe(true);
    expect(evs.some((e) => e.type === 'liftoff')).toBe(true);
    expect(p.v).toBeGreaterThanOrEqual(LIFTOFF);
    for (let i = 0; i < 60; i++) sim.step(1 / 60, { throttleHold: 1, pitch: 0.4 });
    expect(p.y).toBeGreaterThan(p.groundHeight() + RIDE_H);
  });

  test('full throttle ground roll stays on the runway centerline', () => {
    const sim = flatSim();
    sim.world.weather.fieldEnabled = false;
    sim.world.weather.windSpd = 10;
    sim.world.weather.windDir = Math.PI / 2;
    const p = sim.plane;
    for (let i = 0; i < 300; i++) sim.step(1 / 60, { throttleHold: 1 });
    expect(sim.ground.phase).toBe('onGround');
    expect(Math.abs(p.x)).toBeLessThan(1);
    expect(angleDiff(p.yaw, 0)).toBeLessThan(0.05);
  });

  test('a takeoff hop does not count as a landing', () => {
    const sim = flatSim();
    const p = sim.plane;
    for (let i = 0; i < 900; i++) {
      sim.step(1 / 60, { throttleHold: 1, pitch: p.v > 45 ? 0.6 : 0 });
      if (sim.ground.phase === 'airborne') break;
    }
    expect(sim.ground.phase).toBe('airborne');
    p.y = p.groundHeight() + 2;
    p.vy = -1;
    for (let i = 0; i < 120; i++) sim.step(1 / 60, { throttleHold: 0, pitch: 0 });
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'touchdown')).toBe(false);
    expect(sim.landings).toBe(0);
    expect(sim.crashed).toBe(false);
  });

  test('a calm flat approach lands and scores', () => {
    const sim = flatSim();
    sim.mode = 'landing';
    const p = sim.plane;
    p.place(0, 8, -200, 0, 65, 0.05);
    p.vy = -1.5;
    airborne(sim);
    let landed = false;
    for (let i = 0; i < 600; i++) {
      sim.step(1 / 60, { throttleHold: 0.2 });
      if (sim.ground.phase === 'onGround') {
        landed = true;
        break;
      }
    }
    const evs = sim.drainEvents();
    expect(landed).toBe(true);
    expect(sim.crashed).toBe(false);
    expect(evs.some((e) => e.type === 'touchdown')).toBe(true);
    expect(sim.landings).toBe(1);
    expect(sim.scoring.score).toBeGreaterThan(0);
    expect(Math.abs(p.x)).toBeLessThan(20);
  });

  test('a hard off-runway impact crashes in free mode', () => {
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
    expect(sim.crashed).toBe(true);
    expect(sim.ground.phase).toBe('crashed');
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

  test('plane.fuelFrac mirrors fuel percent when fuel is on', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    parkFar(sim);
    calm(sim);
    expect(sim.plane.fuelFrac).toBe(1);
    sim.fuel.level = sim.fuel.cap * 0.5;
    airborne(sim);
    sim.step(0.1, { throttleHold: 1 });
    expect(sim.plane.fuelFrac).toBeCloseTo(sim.fuel.percent(), 9);
    expect(sim.plane.fuelFrac).toBeLessThan(0.5);
  });

  test('plane.fuelFrac stays 1 when fuel is off', () => {
    const sim = makeSim();
    sim.start('free', seeded(3));
    sim.fuelOn = false;
    sim.fuel.level = 0;
    sim.step(0.1, { throttleHold: 1 });
    expect(sim.plane.fuelFrac).toBe(1);
  });

  test('direct-to CDI deflects when the aircraft strays off the leg', () => {
    const sim = flatSim();
    const p = sim.plane;
    // Leg: from the spawn point at the near end of the runway up the
    // centerline to the airport at the origin.
    sim.cycleDirectTo(1);
    expect(sim.directTo).toBe(0);
    p.x += 400; // 400 m right of the leg line: full-scale left deflection
    sim.step(1 / 60, {});
    expect(sim.nav).not.toBeNull();
    expect(sim.nav?.toFrom).toBe(true);
    expect(sim.nav?.cdi).toBeCloseTo(-1, 6);
    p.x = 0;
    sim.step(1 / 60, {});
    expect(sim.nav?.cdi).toBeCloseTo(0, 6);
  });

  test('cycleDirectTo steps forward and backward through a null state', () => {
    const sim = makeSim(7);
    const n = sim.terrain.airports.length;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(sim.directTo).toBeNull();
    sim.cycleDirectTo(1);
    expect(sim.directTo).toBe(0);
    sim.cycleDirectTo(1);
    expect(sim.directTo).toBe(1);
    sim.cycleDirectTo(-1);
    expect(sim.directTo).toBe(0);
    sim.cycleDirectTo(-1);
    expect(sim.directTo).toBeNull();
    sim.cycleDirectTo(-1);
    expect(sim.directTo).toBe(n - 1);
    sim.cycleDirectTo(1);
    expect(sim.directTo).toBeNull();
    for (let i = 0; i <= n; i++) sim.cycleDirectTo(1);
    expect(sim.directTo).toBeNull();
  });

  test('onWeatherFrame fires once per world.update with its exact args', () => {
    const sim = flatSim();
    // Airborne: ground.update() runs after world.update() and would clamp
    // plane.y past the exact value the weather saw.
    sim.plane.y = 300;
    sim.plane.vy = 0;
    const frames: [number, number, number, number][] = [];
    sim.onWeatherFrame = (dt, x, y, z) => frames.push([dt, x, y, z]);
    sim.step(1 / 60, {});
    expect(frames.length).toBe(1);
    expect(frames[0][0]).toBe(1 / 60);
    expect(frames[0][1]).toBe(sim.plane.x);
    expect(frames[0][2]).toBe(sim.plane.y);
    expect(frames[0][3]).toBe(sim.plane.z);
    frames.length = 0;
    sim.menuStep(1 / 60);
    expect(frames.length).toBe(1);
    frames.length = 0;
    sim.demoStep(1 / 60);
    expect(frames.length).toBe(1);
  });

  test('start() replays the whole world when handed the same seed', () => {
    // 'Restart Flight' is a retry of the same world, not a reroll: Game hands
    // the same seed to terrain.reseed() and World, so terrain, airports and
    // ring placement all come back identical.
    const terrain = new TerrainFieldFbm(seeded(5));
    const sim = new Simulation(terrain);
    const sig = () => [
      terrain.treeSeed(),
      JSON.stringify(terrain.airports.map((a) => [a.x, a.z, a.hdg, a.code])),
      JSON.stringify(sim.world.rings.map((r) => [r.x, r.y, r.z, r.kind, r.amp])),
    ];
    sim.start('rings', seeded(2024));
    const first = sig();
    sim.start('rings', seeded(2024));
    expect(sig()).toEqual(first);
    // A different seed must be a different world.
    sim.start('rings', seeded(99));
    expect(sig()[0]).not.toBe(first[0]);
  });
});

describe('Simulation run-state reset', () => {
  function dirtyRun(sim: Simulation): void {
    sim.start('rings', seeded(7));
    sim.landings = 3;
    sim.landTimer = 4;
    sim.clock = 12;
    sim.xcLeg = 2;
    sim.cycleDirectTo(1);
    sim.fuel.level = 1;
    sim.crashed = true;
    sim.over = true;
    sim.landed = true;
    sim.ground.phase = 'crashed';
    sim.drainEvents();
    sim.demoStep(1 / 60);
  }

  function expectClean(sim: Simulation): void {
    expect(sim.time).toBe(0);
    expect(sim.crashed).toBe(false);
    expect(sim.over).toBe(false);
    expect(sim.landed).toBe(false);
    expect(sim.ground.phase).toBe('airborne');
    expect(sim.landings).toBe(0);
    expect(sim.landTimer).toBe(0);
    expect(sim.clock).toBe(0);
    expect(sim.xcLeg).toBe(0);
    expect(sim.directTo).toBeNull();
    expect(sim.fuel.level).toBe(sim.fuel.cap);
    expect(sim.drainEvents().length).toBe(0);
  }

  // The attract loop reads landed/ground/clock straight off the Simulation, so
  // a run that ended crashed or parked must not leak those into menuStep.
  test('toMenu clears the state a finished run leaves behind', () => {
    const sim = makeSim();
    dirtyRun(sim);
    sim.toMenu();
    expectClean(sim);
  });

  test('startDemo clears the state a finished run leaves behind', () => {
    const sim = makeSim();
    dirtyRun(sim);
    sim.startDemo();
    expectClean(sim);
  });

  test('start clears the state a finished run leaves behind', () => {
    const sim = makeSim();
    dirtyRun(sim);
    sim.start('free', seeded(8));
    expect(sim.crashed).toBe(false);
    expect(sim.over).toBe(false);
    expect(sim.landings).toBe(0);
    expect(sim.clock).toBe(0);
    expect(sim.xcLeg).toBe(0);
    expect(sim.directTo).toBeNull();
    expect(sim.fuel.level).toBe(sim.fuel.cap);
    // A fresh flight spawns parked on the runway, not airborne.
    expect(sim.landed).toBe(true);
    expect(sim.ground.phase).toBe('onGround');
  });
});
