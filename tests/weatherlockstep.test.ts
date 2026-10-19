import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import type { WeatherPos } from '../src/core/weather.ts';
import { Weather } from '../src/core/weather.ts';

const flat = () => 0;

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Drive {
  dt: number;
  x: number;
  y: number;
  z: number;
}

function script(seed: number, frames: number): Drive[] {
  const r = lcg(seed);
  let x = 0;
  let y = 400;
  let z = 0;
  const seq: Drive[] = [];
  for (let i = 0; i < frames; i++) {
    const dt = 1 / 60 + (i % 7 === 0 ? r() * 0.4 : 0);
    x += (r() - 0.5) * 40;
    y += (r() - 0.5) * 10;
    z += (r() - 0.5) * 40;
    seq.push({ dt, x, y, z });
  }
  return seq;
}

function wpos(plane: Plane): WeatherPos {
  return { planeX: plane.x, planeY: plane.y, planeZ: plane.z };
}

function apply(seq: Drive[], ws: Weather[], plane: Plane): void {
  for (const d of seq) {
    plane.x = d.x;
    plane.y = d.y;
    plane.z = d.z;
    for (const w of ws) w.update(d.dt, wpos(plane));
  }
}

function samplePoints(): [number, number][] {
  const pts: [number, number][] = [];
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) pts.push([a * 900, b * 900]);
  return pts;
}

const SELS = ['cloud', 'rain', 'storm'] as const;

function assertInSync(a: Weather, b: Weather, pts: [number, number][]): void {
  expect(b.windDir).toBe(a.windDir);
  expect(b.cells.size).toBe(a.cells.size);
  expect(b.hashState()).toBe(a.hashState());
  for (const [x, z] of pts) {
    for (const sel of SELS) expect(b.fieldAt(x, z, sel)).toBe(a.fieldAt(x, z, sel));
  }
}

function fieldDiffs(a: Weather, b: Weather, pts: [number, number][]): number {
  let n = 0;
  for (const [x, z] of pts) {
    for (const sel of SELS) if (a.fieldAt(x, z, sel) !== b.fieldAt(x, z, sel)) n++;
  }
  return n;
}

describe('Weather lockstep sync', () => {
  test('identical instances stay bit-identical under the same call sequence', () => {
    const ws = [new Weather(flat, lcg(7)), new Weather(flat, lcg(7)), new Weather(flat, lcg(7))];
    for (const w of ws) w.seed(0, 0);
    const plane = new Plane(flat);
    const pts = samplePoints();
    let f = 0;
    for (const d of script(4242, 360)) {
      plane.x = d.x;
      plane.y = d.y;
      plane.z = d.z;
      for (const w of ws) w.update(d.dt, wpos(plane));
      if (++f % 60 === 0) {
        assertInSync(ws[0], ws[1], pts);
        assertInSync(ws[0], ws[2], pts);
      }
    }
  });

  test('Math.random instance matches a replica with copied seed/wind fields', () => {
    const main = new Weather(flat, Math.random);
    const rep = new Weather(flat, lcg(1));
    rep.fieldSeed = main.fieldSeed;
    rep.windBase = main.windBase;
    rep.windSpd = main.windSpd;
    rep.windDir = main.windDir;
    main.seed(0, 0);
    rep.seed(0, 0);
    const plane = new Plane(flat);
    const pts = samplePoints();
    let f = 0;
    for (const d of script(4242, 360)) {
      plane.x = d.x;
      plane.y = d.y;
      plane.z = d.z;
      main.update(d.dt, wpos(plane));
      rep.update(d.dt, wpos(plane));
      if (++f % 60 === 0) assertInSync(main, rep, pts);
    }
  });

  test('one extra update() call desyncs replicas permanently', () => {
    const a = new Weather(flat, lcg(11));
    const b = new Weather(flat, lcg(11));
    a.seed(0, 0);
    b.seed(0, 0);
    const plane = new Plane(flat);
    const pts = samplePoints();
    apply(script(99, 240), [a, b], plane);
    assertInSync(a, b, pts);
    b.update(5, wpos(plane));
    expect(b.hashState()).not.toBe(a.hashState());
    apply(script(100, 240), [a, b], plane);
    expect(b.windDir).not.toBe(a.windDir);
    expect(fieldDiffs(a, b, pts)).toBeGreaterThan(0);
  });
});
