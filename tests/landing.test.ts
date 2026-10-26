import { describe, expect, test } from 'bun:test';
import type { Airport } from '../src/core/airport.ts';
import {
  detectTouchdown,
  gradeLanding,
  LANDING_PTS,
  PatternTracker,
  type Touchdown,
} from '../src/core/landing.ts';
import { Plane } from '../src/core/plane.ts';
import { Scoring } from '../src/core/scoring.ts';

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

function td(over: Partial<Touchdown> = {}): Touchdown {
  return {
    airport: flatAirport(),
    along: 0,
    offset: 0,
    speed: 65,
    sink: 1,
    bank: 0,
    ...over,
  };
}

describe('gradeLanding', () => {
  test('perfect touchdown is an A', () => {
    const r = gradeLanding(td());
    expect(r.grade).toBe('A');
    expect(r.pts).toBe(1000);
  });

  test('the grade is the only fault signal, there is no separate crash flag', () => {
    // Sim and HUD read grade/pts. A second boolean saying the same thing can
    // only drift out of step with the grade, so it must not come back.
    expect('crash' in gradeLanding(td())).toBe(false);
    expect('crash' in gradeLanding(td({ sink: 7 }))).toBe(false);
  });

  test('hard sink, over-speed, steep bank and wide offset all grade F with no points', () => {
    for (const over of [{ sink: 7 }, { speed: 115 }, { bank: 0.7 }, { offset: 25 }]) {
      const r = gradeLanding(td(over));
      expect(r.grade).toBe('F');
      expect(r.pts).toBe(0);
    }
  });

  test('many small faults drop the grade to E', () => {
    const r = gradeLanding(td({ speed: 90, sink: 3, offset: 10, along: 400, bank: 0.2 }));
    expect(r.grade).toBe('E');
    expect(r.pts).toBe(LANDING_PTS.E);
  });

  test('two small faults grade B', () => {
    const r = gradeLanding(td({ sink: 2.5, offset: 5 }));
    expect(r.grade).toBe('B');
  });

  test('grades award strictly fewer points as they worsen', () => {
    const perfect = gradeLanding(td());
    const sloppy = gradeLanding(td({ speed: 90, sink: 3, offset: 10, along: 400, bank: 0.2 }));
    expect(perfect.pts).toBeGreaterThan(sloppy.pts);
    expect(LANDING_PTS.A).toBeGreaterThan(LANDING_PTS.B);
    expect(LANDING_PTS.B).toBeGreaterThan(LANDING_PTS.C);
    expect(LANDING_PTS.C).toBeGreaterThan(LANDING_PTS.D);
    expect(LANDING_PTS.D).toBeGreaterThan(LANDING_PTS.E);
    expect(LANDING_PTS.E).toBeGreaterThan(LANDING_PTS.F);
  });
});

describe('detectTouchdown', () => {
  const a = flatAirport();

  test('on the runway at pad level reports the touchdown', () => {
    const plane = new Plane(() => 0);
    plane.place(0, 0.5, 300, 0, 60, 0.5);
    const t = detectTouchdown(plane, [a]);
    expect(t).not.toBeNull();
    expect(t?.along).toBeCloseTo(300, 9);
    expect(t?.offset).toBeCloseTo(0, 9);
    expect(t?.speed).toBe(60);
    expect(t?.sink).toBeCloseTo(0, 9);
  });

  test('well above the runway is not a touchdown', () => {
    const plane = new Plane(() => 0);
    plane.place(0, 10, 300, 0, 60, 0.5);
    expect(detectTouchdown(plane, [a])).toBeNull();
  });

  test('off the runway width is not a touchdown', () => {
    const plane = new Plane(() => 0);
    plane.place(100, 0.5, 300, 0, 60, 0.5);
    expect(detectTouchdown(plane, [a])).toBeNull();
  });

  test('descent rate is reported as sink', () => {
    const plane = new Plane(() => 0);
    plane.place(0, 0.5, 300, 0, 60, 0.5);
    plane.F = [0, -0.1, Math.sqrt(0.99)];
    plane.vy = -6;
    const t = detectTouchdown(plane, [a]);
    expect(t?.sink).toBeCloseTo(6, 6);
  });
});

describe('PatternTracker', () => {
  const a = flatAirport();

  test('downwind, base and final score in order', () => {
    const t = new PatternTracker();
    expect(t.update(a, 300, 0, Math.PI)).toBe(50);
    expect(t.update(a, 300, -700, Math.PI / 2)).toBe(50);
    expect(t.update(a, 50, -1300, 0)).toBe(150);
    expect(t.update(a, 50, -1300, 0)).toBe(0);
  });

  test('legs out of order score nothing', () => {
    const t = new PatternTracker();
    expect(t.update(a, 50, -1300, 0)).toBe(0);
    expect(t.leg).toBe(0);
  });

  test('reset restarts the circuit', () => {
    const t = new PatternTracker();
    t.update(a, 300, 0, Math.PI);
    t.reset();
    expect(t.leg).toBe(0);
    expect(t.update(a, 300, -700, Math.PI / 2)).toBe(0);
  });
});

describe('Plane.place', () => {
  test('sets position, heading and speed with orthonormal axes', () => {
    const plane = new Plane(() => 0);
    plane.place(10, 5, -20, 1.2, 30, 0.8);
    expect(plane.x).toBe(10);
    expect(plane.y).toBe(5);
    expect(plane.z).toBe(-20);
    expect(plane.v).toBe(30);
    expect(plane.throttle).toBe(0.8);
    expect(plane.yaw).toBeCloseTo(1.2, 9);
    expect(plane.pitch).toBeCloseTo(0, 9);
    expect(Math.hypot(...plane.F)).toBeCloseTo(1, 9);
    expect(plane.F[0]).toBeCloseTo(Math.sin(1.2), 9);
    expect(plane.F[2]).toBeCloseTo(Math.cos(1.2), 9);
  });

  test('headings with negative cosine keep up upright and roll zero', () => {
    const plane = new Plane(() => 0);
    plane.place(0, 5, 0, Math.PI, 0, 0);
    expect(plane.U[1]).toBeCloseTo(1, 9);
    expect(plane.roll).toBeCloseTo(0, 9);
    expect(plane.pitch).toBeCloseTo(0, 9);
    plane.place(0, 5, 0, 4, 0, 0);
    expect(plane.U[1]).toBeCloseTo(1, 9);
    expect(plane.roll).toBeCloseTo(0, 9);
  });
});

describe('Scoring.addBonus', () => {
  test('adds points without touching the combo', () => {
    const s = new Scoring();
    s.addRing(10);
    s.addBonus(100);
    expect(s.score).toBe(110);
    expect(s.combo).toBe(1);
  });
});
