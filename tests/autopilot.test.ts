import { describe, expect, test } from 'bun:test';
import { demoInput } from '../src/core/autopilot.ts';
import { Plane } from '../src/core/plane.ts';
import type { Ring } from '../src/core/types.ts';

function makeRing(over: Partial<Ring> = {}): Ring {
  return {
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    nz: 1,
    r: 70,
    flash: 0,
    kind: 0,
    baseY: 0,
    amp: 0,
    spd: 0,
    ph: 0,
    ...over,
  };
}

function levelPlane(height: (x: number, z: number) => number = () => 0): Plane {
  const p = new Plane(height);
  p.F = [0, 0, 1];
  p.R = [1, 0, 0];
  p.U = [0, 1, 0];
  p.pitch = 0;
  p.roll = 0;
  return p;
}

describe('demoInput', () => {
  test('cruises when there are no rings', () => {
    const inp = demoInput(levelPlane(), []);
    expect(inp.throttleHold).toBe(0.62);
    expect(inp.pitch).toBe(0);
    expect(inp.roll).toBe(0);
  });

  test('targets the nearest ring', () => {
    const p = levelPlane();
    const far = makeRing({ x: 0, y: p.y, z: 5000 });
    const near = makeRing({ x: 0, y: p.y, z: 800 });
    const inp = demoInput(p, [far, near]);
    expect(inp.throttleHold).toBe(0.72);
  });

  test('ring straight ahead needs almost no roll', () => {
    const p = levelPlane();
    const inp = demoInput(p, [makeRing({ x: 0, y: p.y, z: 1000 })]);
    expect(Math.abs(inp.roll)).toBeLessThan(0.01);
    expect(inp.pitch).toBeCloseTo(0.03, 6);
  });

  test('ring to the right banks right', () => {
    const p = levelPlane();
    const inp = demoInput(p, [makeRing({ x: 300, y: p.y, z: 1000 })]);
    expect(inp.roll).toBeGreaterThan(0);
  });

  test('ring to the left banks left', () => {
    const p = levelPlane();
    const inp = demoInput(p, [makeRing({ x: -300, y: p.y, z: 1000 })]);
    expect(inp.roll).toBeLessThan(0);
  });

  test('pulls up when terrain is close ahead', () => {
    const p = levelPlane(() => 600);
    p.y = 700;
    const inp = demoInput(p, [makeRing({ x: 0, y: p.y, z: 1000 })]);
    expect(inp.pitch).toBeGreaterThanOrEqual(0.5);
  });

  test('no pull-up when clear of terrain', () => {
    const p = levelPlane(() => 600);
    p.y = 1500;
    const inp = demoInput(p, [makeRing({ x: 0, y: p.y, z: 1000 })]);
    expect(inp.pitch).toBeLessThan(0.5);
  });
});
