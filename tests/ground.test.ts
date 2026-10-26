import { describe, expect, test } from 'bun:test';
import type { Airport } from '../src/core/airport.ts';
import {
  BOUNCE_SINK,
  CRASH_SINK,
  GroundHandling,
  localSlope,
  OFF_STRIP_SINK,
  RIDE_H,
} from '../src/core/ground.ts';
import { Plane } from '../src/core/plane.ts';
import { rotateVec } from '../src/core/rigidbody.ts';

function flatAirport(over: Partial<Airport> = {}): Airport {
  return {
    x: 0,
    z: 0,
    hdg: 0,
    len: 1000,
    wid: 40,
    padR: 650,
    padH: 0,
    code: 'AAA',
    numA: '36',
    numB: '18',
    ...over,
  };
}

const flat = () => 0;
const rwy = [flatAirport()];

function onRwy(plane: Plane, v: number): void {
  plane.place(0, RIDE_H - 0.01, 0, 0, v, 0);
}

describe('GroundHandling touchdown', () => {
  test('gentle contact on the runway transitions to onGround', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -1;
    const ev = g.update(p, 0.02, rwy);
    expect(ev?.type).toBe('touchdown');
    expect(g.phase).toBe('onGround');
    expect(p.y).toBeCloseTo(RIDE_H, 6);
    expect(p.vy).toBe(0);
  });

  test('firm sink bounces the plane back up', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -(BOUNCE_SINK + 1);
    const ev = g.update(p, 0.02, rwy);
    expect(ev?.type).toBe('bounce');
    expect(g.phase).toBe('airborne');
    expect(p.vy).toBeGreaterThan(0);
    expect(g.strut).toBeGreaterThan(0);
  });

  test('sink over the limit crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -(CRASH_SINK + 0.5);
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
    expect(g.phase).toBe('crashed');
  });

  test('heavy bank crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -1;
    p.R = rotateVec(p.R, 0, 0, 0.9, 1);
    p.axes();
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('tail strike on nose-up hard contact crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -2;
    p.F = [0, Math.sin(0.4), Math.cos(0.4)];
    p.axes();
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('fast contact off the runway strip crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    p.place(0, RIDE_H - 0.01, 900, 0, 60, 0);
    p.vy = -1;
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('slow touchdown on flat off-strip terrain survives', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    p.place(0, RIDE_H - 0.01, 900, 0, 30, 0);
    p.vy = -1;
    const ev = g.update(p, 0.02, rwy);
    expect(ev?.type).toBe('touchdown');
    expect(ev?.rough).toBe(true);
    expect(g.phase).toBe('onGround');
  });

  test('firm sink off-strip crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    p.place(0, RIDE_H - 0.01, 900, 0, 30, 0);
    p.vy = -(OFF_STRIP_SINK + 0.5);
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('steep off-strip terrain crashes', () => {
    const g = new GroundHandling();
    const p = new Plane((x) => x * 0.5);
    p.place(100, 50 + RIDE_H - 0.01, 900, 0, 30, 0);
    p.vy = -1;
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('off-strip touchdown on water crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(() => -5);
    p.place(0, RIDE_H - 0.01, 900, 0, 30, 0);
    p.vy = -1;
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('off-strip touchdown with the gear up crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    p.place(0, RIDE_H - 0.01, 900, 0, 30, 0);
    p.vy = -1;
    p.gear = 0;
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('gear-up contact on the runway crashes', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -1;
    p.gear = 0;
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
    expect(g.phase).toBe('crashed');
  });
});

describe('localSlope', () => {
  test('flat ground has zero slope', () => {
    expect(localSlope(flat, 0, 0)).toBe(0);
  });

  test('a constant grade reports its gradient', () => {
    expect(localSlope((x) => 3 * x, 100, 0)).toBeCloseTo(3, 6);
  });

  test('water clamps to level surface', () => {
    expect(localSlope(() => -5, 0, 0)).toBe(0);
  });
});

describe('localSlope', () => {
  test('flat ground has zero slope', () => {
    expect(localSlope(flat, 0, 0)).toBe(0);
  });

  test('a constant grade reports its gradient', () => {
    expect(localSlope((x) => 3 * x, 100, 0)).toBeCloseTo(3, 6);
  });

  test('water clamps to a level surface', () => {
    expect(localSlope(() => -5, 0, 0)).toBe(0);
  });
});

describe('GroundHandling on ground', () => {
  function landed(): [GroundHandling, Plane] {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -1;
    g.update(p, 0.02, rwy);
    return [g, p];
  }

  test('stays on the surface over a terrain step (strut damping)', () => {
    const step = (x: number) => (x > 10 ? 5 : 0);
    const g = new GroundHandling();
    const p = new Plane(step);
    p.place(0, RIDE_H - 0.01, 0, 0, 60, 0.3);
    p.vy = -1;
    g.update(p, 0.02, rwy);
    p.x = 20;
    p.vy = -3;
    g.update(p, 0.02, rwy);
    expect(p.y).toBeCloseTo(5 + RIDE_H, 6);
    expect(p.vy).toBe(0);
    expect(g.phase).toBe('onGround');
    // The gear compression is driven by how far the ground pushed back up,
    // which has to be sampled before plane.y is clamped to the surface.
    expect(g.strut).toBeGreaterThan(0);
    for (let i = 0; i < 200; i++) g.update(p, 0.02, rwy);
    expect(g.strut).toBe(0);
  });

  test('accelerating past rotation speed with back stick lifts off', () => {
    const [g, p] = landed();
    p.place(0, RIDE_H, 0, 0, 60, 1);
    p.F = [0, 0.12, Math.sqrt(1 - 0.0144)];
    p.axes();
    const ev = g.update(p, 0.02, rwy);
    expect(ev?.type).toBe('liftoff');
    expect(g.phase).toBe('airborne');
  });

  test('blow-over: overspeed on the ground with elevator up lifts off', () => {
    const [g, p] = landed();
    p.place(0, RIDE_H, 0, 0, 90, 1);
    p.elev = -0.5;
    const ev = g.update(p, 0.02, rwy);
    expect(ev?.type).toBe('liftoff');
  });

  test('wing dipping on the ground crashes', () => {
    const [g, p] = landed();
    p.R = rotateVec(p.R, 0, 0, 0.6, 1);
    p.axes();
    expect(g.update(p, 0.02, rwy)?.type).toBe('crash');
  });

  test('retracting the gear on the ground crashes', () => {
    const [g, p] = landed();
    p.gear = 0;
    const ev = g.update(p, 0.02, rwy);
    expect(ev?.type).toBe('crash');
    expect(g.phase).toBe('crashed');
  });

  test('crashed phase is terminal', () => {
    const g = new GroundHandling();
    const p = new Plane(flat);
    onRwy(p, 60);
    p.vy = -10;
    g.update(p, 0.02, rwy);
    expect(g.update(p, 0.02, rwy)).toBeNull();
    expect(g.phase).toBe('crashed');
  });
});
