import { describe, expect, test } from 'bun:test';
import { dot, norm } from '../src/core/noise.ts';
import { AOACRIT, liftCoef, Plane, STALL, TRIM0 } from '../src/core/plane.ts';

const flat = () => 0;

function settle(p: Plane, input: object, steps: number, dt = 0.02, clean = false) {
  for (let i = 0; i < steps; i++) {
    p.update(dt, input);
    if (clean) {
      p.gear = 0;
      p.flap = 0;
    }
  }
}

describe('Plane.reset', () => {
  test('starts with orthonormal axes', () => {
    const p = new Plane(flat);
    expect(Math.hypot(...p.F)).toBeCloseTo(1, 9);
    expect(Math.hypot(...p.R)).toBeCloseTo(1, 9);
    expect(Math.hypot(...p.U)).toBeCloseTo(1, 9);
    expect(Math.abs(dot(p.F, p.R))).toBeLessThan(1e-9);
    expect(Math.abs(dot(p.F, p.U))).toBeLessThan(1e-9);
    expect(Math.abs(dot(p.R, p.U))).toBeLessThan(1e-9);
  });

  test('spawn height follows injected height fn', () => {
    const p = new Plane(() => 1234);
    expect(p.y).toBe(1234 + 500);
    expect(new Plane(flat).y).toBe(500);
  });

  test('reset restores initial state', () => {
    const p = new Plane(flat);
    p.x = 999;
    p.v = 5;
    p.reset();
    expect(p.x).toBe(0);
    expect(p.v).toBe(70);
    expect(p.throttle).toBe(0.7);
    expect(p.trim).toBe(TRIM0);
  });
});

describe('liftCoef', () => {
  test('linear below critical AoA, peaks at it, decays after', () => {
    const c1 = liftCoef(0.1, 0);
    const c2 = liftCoef(0.2, 0);
    expect(c2).toBeCloseTo(c1 + (liftCoef(AOACRIT, 0) - liftCoef(0, 0)) * (0.1 / AOACRIT), 6);
    expect(liftCoef(AOACRIT, 0)).toBeGreaterThan(liftCoef(AOACRIT - 0.05, 0));
    expect(liftCoef(AOACRIT + 0.1, 0)).toBeLessThan(liftCoef(AOACRIT, 0));
    expect(liftCoef(AOACRIT + 0.1, 0)).toBeGreaterThan(0);
  });

  test('negative AoA gives negative lift', () => {
    expect(liftCoef(-0.1, 0)).toBeLessThan(0);
  });

  test('flaps raise cl0 and clMax', () => {
    expect(liftCoef(0, 1)).toBeGreaterThan(liftCoef(0, 0));
    expect(liftCoef(AOACRIT, 1)).toBeGreaterThan(liftCoef(AOACRIT, 0));
  });
});

describe('Plane.update', () => {
  test('axes stay orthonormal after aggressive maneuvering', () => {
    const p = new Plane(flat);
    for (let i = 0; i < 300; i++) {
      p.update(0.016, {
        pitch: i % 3 === 0 ? 1 : -1,
        roll: i % 2 === 0 ? 1 : -1,
        rudder: 0.5,
      });
    }
    expect(Math.abs(dot(p.F, p.R))).toBeLessThan(1e-6);
    expect(Math.abs(dot(p.F, p.U))).toBeLessThan(1e-6);
    expect(Math.abs(norm(p.F)[0] ** 2 + norm(p.F)[1] ** 2 + norm(p.F)[2] ** 2 - 1)).toBeLessThan(
      1e-6,
    );
  });

  test('full throttle level flight settles near cruise speed', () => {
    const p = new Plane(flat);
    p.trim = -0.02;
    settle(p, { throttleHold: 1 }, 3000, 0.02, true);
    expect(p.v).toBeGreaterThan(80);
    expect(p.v).toBeLessThan(120);
    expect(Math.abs(p.vy)).toBeLessThan(6);
  });

  test('idle throttle settles at glide speed with a sane sink', () => {
    const p = new Plane(flat);
    p.trim = 0.09;
    settle(p, { throttleHold: 0 }, 3000, 0.02, true);
    expect(p.v).toBeGreaterThan(40);
    expect(p.v).toBeLessThan(75);
    expect(p.vy).toBeLessThan(0);
    expect(p.vy).toBeGreaterThan(-15);
    expect(p.v / -p.vy).toBeGreaterThan(4);
  });

  test('dive trades altitude for speed', () => {
    const p = new Plane(flat);
    p.throttle = 0;
    p.F = [0, -1, 0];
    p.axes();
    p.vx = 0;
    p.vy = -40;
    p.vz = 0;
    const y0 = p.y;
    settle(p, { throttleHold: 0 }, 100, 0.02, true);
    expect(p.y).toBeLessThan(y0);
    expect(p.v).toBeGreaterThan(40);
  });

  test('pulling up past critical AoA stalls the wing', () => {
    const p = new Plane(flat);
    p.trim = 0;
    settle(p, { pitch: 1 }, 200, 0.02, true);
    expect(p.alpha).toBeGreaterThan(AOACRIT);
    expect(p.isStalled()).toBe(true);
  });

  test('no stall in trimmed cruise', () => {
    const p = new Plane(flat);
    settle(p, { throttleHold: 0.7 }, 1000, 0.02, true);
    expect(p.isStalled()).toBe(false);
    expect(p.alpha).toBeLessThan(AOACRIT * 0.9);
  });

  test('headwind reduces airspeed without changing ground speed', () => {
    const p = new Plane(flat);
    p.wind = [0, 0, 20];
    p.vx = 0;
    p.vy = 0;
    p.vz = 70;
    p.update(0.001, {});
    expect(p.v).toBeCloseTo(50, 1);
  });

  test('throttle is clamped to [0, 1]', () => {
    const p = new Plane(flat);
    p.throttle = 1;
    for (let i = 0; i < 100; i++) p.update(0.05, { throttleUp: true });
    expect(p.throttle).toBe(1);
    p.throttle = 0;
    for (let i = 0; i < 100; i++) p.update(0.05, { throttleDown: true });
    expect(p.throttle).toBe(0);
  });

  test('stall speed reference matches clMax', () => {
    const p = new Plane(flat);
    p.gear = 0;
    p.flap = 0;
    p.trim = AOACRIT;
    settle(p, { throttleHold: 0 }, 4000, 0.02, true);
    expect(p.v).toBeGreaterThan(STALL - 8);
    expect(p.v).toBeLessThan(STALL + 8);
  });
});

describe('Plane sideslip', () => {
  test('sideslip decays as the fin weathervanes the nose into the wind', () => {
    const p = new Plane(flat);
    p.trim = 0;
    p.F = [0, 0, 1];
    p.R = [1, 0, 0];
    p.U = [0, 1, 0];
    p.vx = 14;
    p.vy = 0;
    p.vz = 68;
    p.update(0.02, {});
    const b0 = p.beta;
    expect(b0).toBeGreaterThan(0.1);
    settle(p, {}, 300, 0.02, true);
    expect(Math.abs(p.beta)).toBeLessThan(b0);
  });

  test('keel side force pushes velocity toward the nose axis', () => {
    const p = new Plane(flat);
    p.trim = 0;
    p.F = [0, 0, 1];
    p.R = [1, 0, 0];
    p.U = [0, 1, 0];
    p.vx = 20;
    p.vy = 0;
    p.vz = 67;
    settle(p, {}, 200, 0.02, true);
    expect(Math.abs(p.vx)).toBeLessThan(20);
  });

  test('aileron input produces adverse yaw opposite the roll', () => {
    const p = new Plane(flat);
    p.trim = 0;
    settle(p, { roll: 1 }, 60, 0.02, true);
    const yaw0 = p.yaw;
    settle(p, { roll: 1 }, 60, 0.02, true);
    expect(p.yaw - yaw0).toBeLessThan(0);
  });
});

describe('Plane energy and ground effect', () => {
  test('zoom climb trades airspeed for altitude', () => {
    const p = new Plane(flat);
    p.place(0, 400, 0, 0, 115, 0.3);
    p.trim = -0.02;
    settle(p, { pitch: 0.7 }, 40, 0.02, true);
    const y0 = p.y;
    const v0 = p.v;
    settle(p, {}, 150, 0.02, true);
    expect(p.y).toBeGreaterThan(y0 + 20);
    expect(p.v).toBeLessThan(v0 - 10);
  });

  test('ground effect boosts lift within one wingspan of the surface', () => {
    const high = new Plane(flat);
    high.place(0, 300, 0, 0, 70, 0.5);
    high.update(0.02, {});
    const low = new Plane(flat);
    low.place(0, 2, 0, 0, 70, 0.5);
    low.update(0.02, {});
    expect(low.gLoad).toBeGreaterThan(high.gLoad * 1.05);
  });

  test('ground effect fades out above the wingspan band', () => {
    const p = new Plane(flat);
    p.place(0, 40, 0, 0, 70, 0.5);
    p.update(0.02, {});
    const q = new Plane(flat);
    q.place(0, 2, 0, 0, 70, 0.5);
    q.update(0.02, {});
    expect(p.gLoad).toBeCloseTo(q.gLoad / 1.147, 2);
  });
});

describe('Plane.groundHeight', () => {
  test('uses injected height fn and clamps water to 0', () => {
    const p = new Plane((x) => x);
    p.x = 50;
    expect(p.groundHeight()).toBe(50);
    p.x = -50;
    expect(p.groundHeight()).toBe(0);
  });
});

describe('Plane control surfaces', () => {
  test('surfaces follow inputs and stay bounded', () => {
    const p = new Plane(flat);
    p.v = 90;
    for (let i = 0; i < 60; i++) p.update(0.05, { pitch: 1, roll: -1, rudder: 1 });
    expect(p.elev).toBeGreaterThan(0.9);
    expect(p.ail).toBeLessThan(-0.9);
    expect(p.rud).toBeGreaterThan(0.9);
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(Math.abs(p.elev)).toBeLessThan(0.05);
    expect(Math.abs(p.ail)).toBeLessThan(0.05);
    expect(Math.abs(p.rud)).toBeLessThan(0.05);
  });

  test('gear extends when slow, retracts when fast', () => {
    const p = new Plane(flat);
    p.trim = -0.02;
    p.vx = 0;
    p.vy = 0;
    p.vz = 110;
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(p.gear).toBeLessThan(0.1);
    p.vx = 0;
    p.vy = 0;
    p.vz = 50;
    p.throttle = 0;
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(p.gear).toBeGreaterThan(0.9);
  });

  test('flaps deploy only with gear down and slow speed', () => {
    const p = new Plane(flat);
    p.trim = -0.02;
    p.vx = 0;
    p.vy = 0;
    p.vz = 110;
    for (let i = 0; i < 300; i++) p.update(0.05, {});
    expect(p.flap).toBeLessThan(0.05);
    p.vx = 0;
    p.vy = 0;
    p.vz = 45;
    p.throttle = 0;
    for (let i = 0; i < 400; i++) {
      p.update(0.05, {});
      p.vx = 0;
      p.vy = 0;
      p.vz = 45;
    }
    expect(p.flap).toBeGreaterThan(0.9);
  });
});
