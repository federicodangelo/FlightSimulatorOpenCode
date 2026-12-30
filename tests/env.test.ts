import { describe, expect, test } from 'bun:test';
import { Env, TOD_NAMES, VIS_NAMES } from '../src/render/env.ts';

describe('Env palettes', () => {
  test('every time-of-day palette has a normalized sun direction', () => {
    for (let t = 0; t < TOD_NAMES.length; t++) {
      const e = new Env(t);
      const l = Math.hypot(e.L[0], e.L[1], e.L[2]);
      expect(l).toBeCloseTo(1, 6);
    }
  });

  test('constructor out-of-range falls back to Day', () => {
    const a = new Env(99);
    const day = new Env(0);
    expect(a.AMB).toBe(day.AMB);
  });

  test('setTod switches palette fields', () => {
    const e = new Env(0);
    const dusk = new Env(2);
    e.setTod(2);
    expect(e.AMB).toBe(dusk.AMB);
    expect(e.FOG[0]).toBe(dusk.FOG[0]);
    expect(e.SKY1[2]).toBe(dusk.SKY1[2]);
  });

  test('setTod out-of-range falls back to Day', () => {
    const e = new Env(2);
    e.setTod(7);
    expect(e.AMB).toBe(new Env(0).AMB);
  });

  test('setVis maps visibility index to fog multiplier', () => {
    const e = new Env();
    e.setVis(0);
    expect(e.visMul).toBe(1);
    e.setVis(1);
    expect(e.visMul).toBe(1.5);
    e.setVis(2);
    expect(e.visMul).toBe(2.2);
    e.setVis(5);
    expect(e.visMul).toBe(1);
  });

  test('visibility names cover all three settings', () => {
    expect(VIS_NAMES.length).toBe(3);
    expect(TOD_NAMES.length).toBe(3);
  });

  test('palette arrays are owned copies, not the shared table', () => {
    // Every Env used to hand out the same arrays the palette table holds, so
    // one in-place tint on one scene repainted every other Env and every later
    // palette switch.
    const a = new Env(0);
    const b = new Env(0);
    expect(a.FOG).not.toBe(b.FOG);
    expect(a.SKY1).not.toBe(b.SKY1);
    expect(a.TINT).not.toBe(b.TINT);
    a.FOG[0] = 0;
    a.TINT[1] = 0;
    const again = new Env(0);
    expect(again.FOG[0]).not.toBe(0);
    expect(again.TINT[1]).not.toBe(0);
    // setTod copies too, so switching does not re-alias the table.
    a.setTod(2);
    const dusk = new Env(2);
    expect(a.SKY2).not.toBe(dusk.SKY2);
    a.SKY2[0] = 0;
    expect(dusk.SKY2[0]).not.toBe(0);
  });
});
