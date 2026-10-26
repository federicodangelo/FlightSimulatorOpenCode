import { describe, expect, test } from 'bun:test';
import type { Airport } from '../src/core/airport.ts';
import { navReadout, nearestAirport } from '../src/core/nav.ts';
import type { Vec2 } from '../src/core/types.ts';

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

describe('nearestAirport', () => {
  test('returns the closest airport in x/z', () => {
    const a = flatAirport({ code: 'A' });
    const b = flatAirport({ x: 5000, code: 'B' });
    expect(nearestAirport([a, b], 4800, 0)?.code).toBe('B');
    expect(nearestAirport([a, b], 2000, 0)?.code).toBe('A');
  });

  test('empty list yields null', () => {
    expect(nearestAirport([], 0, 0)).toBeNull();
  });
});

describe('navReadout VOR', () => {
  const a = flatAirport();

  test('north of the station on OBS 0 is centered FROM', () => {
    const r = navReadout(a, 0, 100, 1000, 0);
    expect(r.radial).toBeCloseTo(0, 9);
    expect(r.cdi).toBeCloseTo(0, 9);
    expect(r.toFrom).toBe(false);
    expect(r.dist).toBeCloseTo(Math.hypot(100, 1000), 6);
  });

  test('bearing points back at the station', () => {
    const r = navReadout(a, 0, 100, 1000, 0);
    expect(Math.abs(r.bearing)).toBeCloseTo(Math.PI, 9);
  });

  test('east of the OBS course deflects the needle left when FROM', () => {
    const r = navReadout(a, 1000, 100, 0, 0);
    expect(r.radial).toBeCloseTo(Math.PI / 2, 9);
    expect(r.cdi).toBeCloseTo(-1, 9);
    expect(r.toFrom).toBe(false);
  });

  test('flying toward the station on the radial gives a TO flag', () => {
    const r = navReadout(a, 0, 100, 1000, Math.PI);
    expect(r.toFrom).toBe(true);
    expect(r.cdi).toBeCloseTo(0, 9);
  });

  test('TO flag deflects the needle opposite to FROM', () => {
    const from = navReadout(a, 1000, 100, 0, Math.PI / 2 - 0.5);
    const to = navReadout(a, 1000, 100, 0, -Math.PI / 2 + 0.5);
    expect(from.toFrom).toBe(false);
    expect(to.toFrom).toBe(true);
    expect(from.cdi).toBeCloseTo(-Math.sin(0.5), 9);
    expect(to.cdi).toBeCloseTo(Math.sin(0.5), 9);
  });
});

describe('navReadout ILS', () => {
  const a = flatAirport();

  test('on the glideslope ahead of the threshold reads zero deviation', () => {
    const gsAlt = (1000 + 340) * Math.tan((3 * Math.PI) / 180);
    const r = navReadout(a, 0, gsAlt, -1500, 0);
    expect(r.onIls).toBe(true);
    expect(r.loc).toBeCloseTo(0, 9);
    expect(r.gs).toBeCloseTo(0, 6);
  });

  test('the glideslope crosses the threshold above ground level', () => {
    const r = navReadout(a, 0, 340 * Math.tan((3 * Math.PI) / 180), -500, 0);
    expect(r.gs).toBeCloseTo(0, 6);
    expect(340 * Math.tan((3 * Math.PI) / 180)).toBeGreaterThan(10);
  });

  test('lateral offset saturates the localizer', () => {
    expect(navReadout(a, 150, 52, -1500, 0).loc).toBeCloseTo(1, 9);
    expect(navReadout(a, -150, 52, -1500, 0).loc).toBeCloseTo(-1, 9);
  });

  test('the reverse end publishes ILS too', () => {
    const gsAlt = (1000 + 340) * Math.tan((3 * Math.PI) / 180);
    const r = navReadout(a, 0, gsAlt, 1500, 0);
    expect(r.onIls).toBe(true);
    expect(r.loc).toBeCloseTo(0, 9);
    expect(r.gs).toBeCloseTo(0, 6);
  });

  test('reverse-end lateral offset mirrors the localizer needle', () => {
    expect(navReadout(a, 75, 52, -1500, 0).loc).toBeCloseTo(0.5, 9);
    expect(navReadout(a, 75, 52, 1500, 0).loc).toBeCloseTo(-0.5, 9);
  });

  test('above the glideslope reads positive', () => {
    const r = navReadout(a, 0, 132, -1500, 0);
    expect(r.gs).toBeGreaterThan(0.5);
  });

  test('past the threshold or far outside the funnel is not on ILS', () => {
    expect(navReadout(a, 0, 52, 0, 0).onIls).toBe(false);
    expect(navReadout(a, 0, 52, -13000, 0).onIls).toBe(false);
    expect(navReadout(a, 700, 52, -1500, 0).onIls).toBe(false);
  });
});

describe('navReadout leg cross-track', () => {
  // Eastbound leg: origin at the origin, station (the tuned airport) due east.
  const a = flatAirport({ x: 8000, z: 0 });
  const leg: Vec2 = [0, 0];

  test('on the leg line reads centered and still short of the station', () => {
    const r = navReadout(a, 4000, 100, 0, 0, leg);
    expect(r.cdi).toBeCloseTo(0, 9);
    expect(r.toFrom).toBe(true);
  });

  test('right of the leg line deflects the needle full left', () => {
    const r = navReadout(a, 4000, 100, -150, 0, leg);
    expect(r.cdi).toBeCloseTo(-1, 9);
    expect(r.toFrom).toBe(true);
  });

  test('left of the leg line deflects proportional to the offset', () => {
    expect(navReadout(a, 4000, 100, 75, 0, leg).cdi).toBeCloseTo(0.5, 9);
    expect(navReadout(a, 4000, 100, 900, 0, leg).cdi).toBeCloseTo(1, 9);
  });

  test('the needle holds its deflection along the whole leg', () => {
    const near = navReadout(a, 1000, 100, -60, 0, leg).cdi;
    const far = navReadout(a, 7000, 100, -60, 0, leg).cdi;
    expect(near).toBeCloseTo(-0.4, 9);
    expect(far).toBeCloseTo(-0.4, 9);
  });

  test('past the station the flag flips to FROM', () => {
    const r = navReadout(a, 9000, 100, 0, 0, leg);
    expect(r.toFrom).toBe(false);
    expect(r.cdi).toBeCloseTo(0, 9);
  });

  test('a leg readout ignores the OBS argument', () => {
    const one = navReadout(a, 4000, 100, -150, 0, leg);
    const two = navReadout(a, 4000, 100, -150, 2.3, leg);
    expect(one.cdi).toBeCloseTo(two.cdi, 9);
    expect(one.toFrom).toBe(two.toFrom);
  });

  test('a zero-length leg falls back to the angular readout without NaN', () => {
    const r = navReadout(a, 4000, 100, -150, 0, [a.x, a.z]);
    expect(Number.isFinite(r.cdi)).toBe(true);
    expect(Math.abs(r.cdi)).toBeLessThanOrEqual(1);
  });

  test('without a leg the readout stays the angular VOR one', () => {
    const r = navReadout(a, 4000, 100, -150, 0);
    expect(r.toFrom).toBe(Math.cos(r.radial) < 0);
    expect(r.cdi).toBeCloseTo(r.toFrom ? Math.sin(r.radial) : -Math.sin(r.radial), 9);
  });
});
