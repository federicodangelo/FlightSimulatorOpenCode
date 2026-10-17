import { describe, expect, test } from 'bun:test';
import { FUEL_CAP, FUEL_IDLE, FUEL_MAX, Fuel } from '../src/core/fuel.ts';

describe('Fuel', () => {
  test('starts full', () => {
    const f = new Fuel();
    expect(f.level).toBe(FUEL_CAP);
    expect(f.percent()).toBe(1);
    expect(f.empty()).toBe(false);
  });

  test('burns faster at full throttle than at idle', () => {
    const idle = new Fuel();
    const full = new Fuel();
    idle.update(1, 0);
    full.update(1, 1);
    expect(idle.level).toBeCloseTo(FUEL_CAP - FUEL_IDLE, 6);
    expect(full.level).toBeCloseTo(FUEL_CAP - FUEL_IDLE - FUEL_MAX, 6);
    expect(full.level).toBeLessThan(idle.level);
  });

  test('level clamps at zero and empty flags', () => {
    const f = new Fuel(1);
    f.update(100, 1);
    expect(f.level).toBe(0);
    expect(f.empty()).toBe(true);
    expect(f.percent()).toBe(0);
  });

  test('refuel restores level up to capacity', () => {
    const f = new Fuel();
    f.update(300, 1);
    expect(f.empty()).toBe(true);
    f.refuel(1);
    expect(f.level).toBeCloseTo(5, 6);
    f.refuel(1000);
    expect(f.level).toBe(FUEL_CAP);
    expect(f.empty()).toBe(false);
  });

  test('endurance scales with level and throttle', () => {
    const f = new Fuel();
    expect(f.endurance(1)).toBeCloseTo(FUEL_CAP / (FUEL_IDLE + FUEL_MAX), 6);
    f.update(100, 1);
    expect(f.endurance(1)).toBeCloseTo(
      (FUEL_CAP - 100 * (FUEL_IDLE + FUEL_MAX)) / (FUEL_IDLE + FUEL_MAX),
      6,
    );
    expect(f.endurance(0)).toBeGreaterThan(f.endurance(1));
  });
});
