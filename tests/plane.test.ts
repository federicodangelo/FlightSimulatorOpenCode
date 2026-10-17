import { describe, expect, test } from 'bun:test';
import { dot, norm } from '../src/core/noise.ts';
import { Plane, STALL } from '../src/core/plane.ts';

const flat = () => 0;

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

  test('level flight accelerates toward throttle * 115', () => {
    const p = new Plane(flat);
    p.pitch = 0;
    p.F = [0, 0, 1];
    for (let i = 0; i < 500; i++) p.update(0.05, { throttleHold: 1 });
    expect(p.v).toBeGreaterThan(110);
    expect(p.v).toBeLessThanOrEqual(115 + 1e-6);
  });

  test('idle throttle decelerates and never goes negative', () => {
    const p = new Plane(flat);
    for (let i = 0; i < 500; i++) p.update(0.05, { throttleHold: 0 });
    expect(p.v).toBeGreaterThanOrEqual(0);
    expect(p.v).toBeLessThan(5);
  });

  test('dive trades altitude for speed', () => {
    const p = new Plane(flat);
    p.throttle = 0;
    p.v = 20;
    p.F = [0, -1, 0];
    p.pitch = -Math.PI / 2;
    const y0 = p.y;
    p.update(0.1, { throttleHold: 0 });
    expect(p.y).toBeLessThan(y0);
    expect(p.v).toBeGreaterThan(20);
  });

  test('stall adds sink below STALL speed', () => {
    const p = new Plane(flat);
    p.F = [0, 0, 1];
    p.pitch = 0;
    p.v = 0;
    p.throttle = 0;
    const y0 = p.y;
    p.update(0.1, {});
    expect(y0 - p.y).toBeCloseTo(30 * 0.1, 6);
    expect(p.isStalled()).toBe(true);
    expect(STALL).toBe(27);
  });

  test('no sink at cruise speed', () => {
    const p = new Plane(flat);
    p.F = [0, 0, 1];
    p.v = 70;
    p.throttle = 0.6;
    const y0 = p.y;
    p.update(0.1, {});
    expect(p.y).toBeCloseTo(y0, 6);
    expect(p.isStalled()).toBe(false);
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
    p.v = 110;
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(p.gear).toBeLessThan(0.1);
    p.v = 50;
    p.throttle = 0;
    for (let i = 0; i < 200; i++) p.update(0.05, {});
    expect(p.gear).toBeGreaterThan(0.9);
  });

  test('flaps deploy only with gear down and slow speed', () => {
    const p = new Plane(flat);
    p.v = 110;
    for (let i = 0; i < 300; i++) p.update(0.05, {});
    expect(p.flap).toBeLessThan(0.05);
    p.v = 45;
    p.throttle = 0;
    for (let i = 0; i < 400; i++) p.update(0.05, {});
    expect(p.flap).toBeGreaterThan(0.9);
  });
});
