import { describe, expect, test } from 'bun:test';
import { FlightFx } from '../src/core/fx.ts';
import { Plane } from '../src/core/plane.ts';

const flat = () => 0;

function makePlane(v: number, roll = 0): Plane {
  const p = new Plane(flat);
  p.v = v;
  p.roll = roll;
  return p;
}

describe('FlightFx.update', () => {
  test('stalled plane emits wing vapor', () => {
    const fx = new FlightFx();
    const p = makePlane(10);
    p.alpha = 0.3;
    expect(fx.update(0.05, p, 0.5).wings).toBe(true);
  });

  test('hard bank at speed emits wing vapor', () => {
    const fx = new FlightFx();
    const p = makePlane(60, Math.PI / 2);
    expect(fx.update(0.05, p, 0.5).wings).toBe(true);
  });

  test('straight level flight emits nothing', () => {
    const fx = new FlightFx();
    const p = makePlane(60, 0);
    const e = fx.update(0.05, p, 0.9);
    expect(e.wings).toBe(false);
    expect(e.tail).toBe(false);
  });

  test('vapor respects the emission cadence', () => {
    const fx = new FlightFx();
    const p = makePlane(60, Math.PI / 2);
    expect(fx.update(0.02, p, 0.5).wings).toBe(false);
    expect(fx.update(0.02, p, 0.5).wings).toBe(false);
    expect(fx.update(0.02, p, 0.5).wings).toBe(true);
  });

  test('tail trail only above 95 speed', () => {
    const fx = new FlightFx();
    expect(fx.update(0.07, makePlane(100), 0.8).tail).toBe(true);
    expect(fx.update(0.07, makePlane(90), 0.8).tail).toBe(false);
  });

  test('dry air suppresses the tail contrail', () => {
    const fx = new FlightFx();
    for (let i = 0; i < 20; i++) expect(fx.update(0.07, makePlane(110), 0.3).tail).toBe(false);
  });
});
