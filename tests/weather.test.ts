import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import type { WeatherCell } from '../src/core/types.ts';
import { Weather } from '../src/core/weather.ts';

const flat = () => 0;

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function make(seed = 1) {
  const plane = new Plane(flat);
  const weather = new Weather(flat, lcg(seed));
  return { plane, weather };
}

function makeForced(seed = 1) {
  const { plane, weather } = make(seed);
  weather.fieldEnabled = false;
  return { plane, weather };
}

function step(weather: Weather, plane: Plane, n: number): void {
  for (let i = 0; i < n; i++) weather.update(1 / 60, plane);
}

function forceCells(weather: Weather, at: [number, number], over: Partial<WeatherCell>): void {
  const target = Weather.cellKey(at[0], at[1]);
  for (const c of weather.cells.values()) {
    const o = c.key === target ? over : {};
    c.cloud = o.cloud ?? 0;
    c.rain = o.rain ?? 0;
    c.storm = o.storm ?? 0;
    c.fog = o.fog ?? 0;
    c.turb = o.turb ?? 0;
  }
}

function spawnAt(weather: Weather, plane: Plane, over: Partial<WeatherCell>): void {
  step(weather, plane, 1);
  forceCells(weather, [plane.x, plane.z], over);
  step(weather, plane, 31);
}

describe('Weather constructor', () => {
  test('starts empty until cells seed', () => {
    const { plane, weather } = make();
    expect(weather.clouds.length).toBe(0);
    expect(weather.zones.length).toBe(0);
    expect(weather.storms.length).toBe(0);
    expect(weather.fogs.length).toBe(0);
    weather.seed(plane.x, plane.z);
    expect(weather.cells.size).toBeGreaterThan(0);
  });

  test('generates 4 flocks with matching phase arrays', () => {
    const { weather } = make();
    expect(weather.flocks.length).toBe(4);
    for (const f of weather.flocks) {
      expect(f.n).toBeGreaterThanOrEqual(7);
      expect(f.n).toBeLessThanOrEqual(12);
      expect(f.ph.length).toBe(f.n);
      expect(f.y).toBeGreaterThanOrEqual(250);
      expect(f.y).toBeLessThan(900);
      expect(f.spd).toBeGreaterThanOrEqual(14);
      expect(f.spd).toBeLessThan(24);
    }
  });

  test('seed populates a ring of cells around the plane', () => {
    const { plane, weather } = make();
    weather.seed(plane.x, plane.z);
    expect(weather.cells.size).toBe(121);
  });
});

describe('Weather cell spawning', () => {
  test('storm cell spawns a storm with field-driven radii', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, turb: 0.5 });
    expect(weather.storms.length).toBe(1);
    const s = weather.storms[0];
    const key = Weather.cellKey(plane.x, plane.z);
    const cell = weather.cells.get(key);
    expect(cell?.feature).toBe(s);
    expect(Math.abs(s.x - cell!.cx)).toBeLessThanOrEqual(Weather.CELL * 0.35);
    expect(Math.abs(s.z - cell!.cz)).toBeLessThanOrEqual(Weather.CELL * 0.35);
    expect(s.r).toBeGreaterThanOrEqual(2200);
    expect(s.r).toBeLessThan(4200);
    expect(s.core).toBeGreaterThanOrEqual(s.r * 0.3);
    expect(s.core).toBeLessThan(s.r);
    expect(s.deck.puffs.length).toBeGreaterThanOrEqual(8);
    expect(s.deck.puffs.length).toBeLessThanOrEqual(12);
    expect(s.fade).toBeGreaterThan(0);
    expect(s.fade).toBeLessThan(1);
  });

  test('rain cell spawns a zone with deck puffs inside it', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    expect(weather.zones.length).toBe(1);
    const zn = weather.zones[0];
    expect(zn.r).toBeGreaterThanOrEqual(1800);
    expect(zn.r).toBeLessThan(3300);
    for (const p of zn.deck.puffs) expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(zn.r * 0.55);
  });

  test('fog cell spawns a fog bank above terrain', () => {
    const plane = new Plane(() => 500);
    const weather = new Weather(() => 500, lcg(3));
    weather.fieldEnabled = false;
    step(weather, plane, 1);
    forceCells(weather, [plane.x, plane.z], { fog: 0.9 });
    step(weather, plane, 31);
    expect(weather.fogs.length).toBe(1);
    const fb = weather.fogs[0];
    expect(fb.y).toBeGreaterThanOrEqual(560);
    expect(fb.r).toBeGreaterThanOrEqual(400);
    expect(fb.r).toBeLessThan(900);
  });

  test('cloud cell spawns puffs that advect and wrap inside the cell', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { cloud: 1 });
    expect(weather.clouds.length).toBe(1);
    const c = weather.clouds[0];
    expect(c.puffs.length).toBe(6);
    const before = c.puffs.map((p) => p.dx);
    step(weather, plane, 600);
    let moved = 0;
    for (let j = 0; j < c.puffs.length; j++) {
      if (c.puffs[j].dx !== before[j]) moved++;
      expect(Math.abs(c.puffs[j].dx)).toBeLessThanOrEqual(Weather.CELL / 2 + 1);
      expect(Math.abs(c.puffs[j].dz)).toBeLessThanOrEqual(Weather.CELL / 2 + 1);
    }
    expect(moved).toBeGreaterThan(0);
  });

  test('one dominant feature per cell (storm beats rain beats fog)', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, rain: 0.9, fog: 0.9 });
    expect(weather.storms.length).toBe(1);
    expect(weather.zones.length).toBe(0);
    expect(weather.fogs.length).toBe(0);
  });

  test('no two features share a cell', () => {
    const { plane, weather } = make();
    step(weather, plane, 600);
    const keys = new Set<number>();
    for (const f of [...weather.zones, ...weather.storms]) {
      const k = Weather.cellKey(f.x, f.z);
      expect(keys.has(k)).toBe(false);
      keys.add(k);
    }
  });
});

describe('Weather cell lifecycle', () => {
  test('features fade in over ~8 s', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    const s = weather.storms[0];
    expect(s.fade).toBeLessThan(1);
    step(weather, plane, 480);
    expect(s.fade).toBeGreaterThanOrEqual(0.99);
  });

  test('hysteresis: mild dip below spawn threshold does not kill the feature', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    forceCells(weather, [plane.x, plane.z], { storm: 0.58 });
    step(weather, plane, 600);
    expect(weather.storms.length).toBe(1);
  });

  test('feature below despawn threshold dies, fades out and is removed', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    const s = weather.storms[0];
    forceCells(weather, [plane.x, plane.z], { storm: 0.2 });
    step(weather, plane, 31);
    const cell = weather.cells.get(Weather.cellKey(plane.x, plane.z));
    expect(cell?.dying).toBe(true);
    step(weather, plane, 120);
    expect(s.fade).toBeLessThan(1);
    step(weather, plane, 360);
    expect(weather.storms.length).toBe(0);
    expect(weather.cells.get(Weather.cellKey(plane.x, plane.z))?.feature).toBeNull();
  });

  test('fade decreases monotonically while dying', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    const s = weather.storms[0];
    step(weather, plane, 600);
    forceCells(weather, [plane.x, plane.z], { storm: 0.2 });
    step(weather, plane, 31);
    let prev = s.fade;
    for (let i = 0; i < 300; i++) {
      weather.update(1 / 60, plane);
      expect(s.fade).toBeLessThanOrEqual(prev + 1e-9);
      prev = s.fade;
    }
  });

  test('no flicker: count changes bounded and lifetimes respect fade', () => {
    const { plane, weather } = make();
    step(weather, plane, 120);
    const firstSeen = new Map<object, number>();
    let prev = new Set<object>([
      ...weather.zones,
      ...weather.storms,
      ...weather.fogs,
      ...weather.clouds,
    ]);
    for (let s = 1; s <= 600; s++) {
      weather.update(1 / 60, plane);
      const cur = new Set<object>([
        ...weather.zones,
        ...weather.storms,
        ...weather.fogs,
        ...weather.clouds,
      ]);
      for (const f of cur) if (!firstSeen.has(f)) firstSeen.set(f, s);
      for (const f of prev)
        if (!cur.has(f) && firstSeen.has(f))
          expect(s - firstSeen.get(f)!).toBeGreaterThanOrEqual(360);
      expect(Math.abs(cur.size - prev.size)).toBeLessThanOrEqual(8);
      prev = cur;
    }
  });

  test('cells beyond the despawn ring die and are dropped', () => {
    const { plane, weather } = make();
    step(weather, plane, 1);
    expect(weather.cells.size).toBeGreaterThan(0);
    plane.x = 20000;
    plane.z = 20000;
    step(weather, plane, 420);
    const pcx = Math.floor(plane.x / Weather.CELL);
    const pcz = Math.floor(plane.z / Weather.CELL);
    for (const c of weather.cells.values()) {
      const gx = Math.round(c.cx / Weather.CELL);
      const gz = Math.round(c.cz / Weather.CELL);
      expect(Math.max(Math.abs(gx - pcx), Math.abs(gz - pcz))).toBeLessThanOrEqual(7);
    }
    expect(weather.cells.size).toBeLessThanOrEqual(121);
  });
});

describe('Weather rain drops', () => {
  function zoneNear() {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    step(weather, plane, 480);
    return { plane, weather, zn: weather.zones[0] };
  }

  test('drop count scales with fade', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    step(weather, plane, 31);
    const zn = weather.zones[0];
    let live = 0;
    for (const d of zn.drops) if (d.spd > 0) live++;
    expect(live).toBeGreaterThan(0);
    expect(live).toBeLessThan(75);
    step(weather, plane, 600);
    live = 0;
    for (const d of zn.drops) if (d.spd > 0) live++;
    expect(live).toBe(150);
  });

  test('drops fall in world space, not camera space', () => {
    const { plane, weather, zn } = zoneNear();
    step(weather, plane, 60);
    expect(zn.drops.length).toBeGreaterThanOrEqual(100);
    plane.x += 5000;
    step(weather, plane, 60);
    let kept = 0;
    for (const d of zn.drops) if (Math.abs(d.x - plane.x) > 1000) kept++;
    expect(kept).toBeGreaterThan(100);
  });

  test('zone drop speeds in range and drops stay near the plane', () => {
    const { plane, weather, zn } = zoneNear();
    step(weather, plane, 120);
    let live = 0;
    for (const d of zn.drops) {
      if (d.spd === 0) continue;
      live++;
      expect(d.spd).toBeGreaterThanOrEqual(60);
      expect(d.spd).toBeLessThan(92);
      expect(Math.hypot(d.x - plane.x, d.z - plane.z)).toBeLessThanOrEqual(320);
      expect(d.y).toBeLessThanOrEqual(plane.y + 160);
    }
    expect(live).toBeGreaterThan(100);
  });

  test('drops spawn inside the zone when the plane is nearby but outside', () => {
    const { plane, weather, zn } = zoneNear();
    plane.x = zn.x + zn.r + 400;
    step(weather, plane, 120);
    for (const d of zn.drops) {
      if (d.spd === 0) continue;
      expect(Math.hypot(d.x - zn.x, d.z - zn.z)).toBeLessThanOrEqual(zn.r);
    }
  });

  test('drops keep falling and stay inside the zone when the plane leaves', () => {
    const { plane, weather, zn } = zoneNear();
    step(weather, plane, 60);
    plane.x = zn.x + zn.r + 2000;
    step(weather, plane, 30);
    for (const d of zn.drops) {
      if (d.spd === 0) continue;
      expect(Math.hypot(d.x - zn.x, d.z - zn.z)).toBeLessThanOrEqual(zn.r + 30);
    }
  });

  test('storm core keeps a heavier drop pool', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, turb: 0.5 });
    const s = weather.storms[0];
    step(weather, plane, 600);
    let live = 0;
    for (const d of s.drops) {
      if (d.spd === 0) continue;
      live++;
      expect(d.spd).toBeGreaterThanOrEqual(88);
      expect(d.spd).toBeLessThan(128);
    }
    expect(live).toBe(220);
  });
});

describe('Weather.update', () => {
  test('advances time', () => {
    const { plane, weather } = make();
    const t0 = weather.t;
    step(weather, plane, 10);
    expect(weather.t).toBeCloseTo(t0 + 10 / 60, 10);
  });

  test('nearby flocks drift slowly', () => {
    const { plane, weather } = make();
    const f = weather.flocks[0];
    f.x = plane.x + 100;
    f.z = plane.z + 100;
    const x0 = f.x;
    weather.update(1 / 60, plane);
    expect(Math.abs(f.x - x0)).toBeLessThan(1);
  });

  test('far flocks respawn near the plane, facing it', () => {
    const { plane, weather } = make();
    const f = weather.flocks[0];
    f.x = plane.x + 9000;
    f.z = plane.z;
    weather.update(1 / 60, plane);
    const d = Math.hypot(f.x - plane.x, f.z - plane.z);
    expect(d).toBeGreaterThanOrEqual(1500);
    expect(d).toBeLessThanOrEqual(2700);
    const toPlane = Math.atan2(plane.z - f.z, plane.x - f.x);
    let diff = Math.atan2(Math.sin(f.a - toPlane), Math.cos(f.a - toPlane));
    if (diff < 0) diff = -diff;
    expect(diff).toBeLessThanOrEqual(0.6);
  });
});

describe('Weather wind', () => {
  test('wind speed in range and windVec matches speed', () => {
    const { weather } = make();
    expect(weather.windSpd).toBeGreaterThanOrEqual(2);
    expect(weather.windSpd).toBeLessThan(12);
    const [wx, wz] = weather.windVec();
    expect(Math.hypot(wx, wz)).toBeCloseTo(weather.windSpd, 10);
  });

  test('cloud puffs drift with the wind and shadow circles follow', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { cloud: 1 });
    const c = weather.clouds[0];
    const before = c.puffs.map((p) => p.dx + p.dz);
    step(weather, plane, 1);
    let moved = false;
    for (let j = 0; j < c.puffs.length; j++)
      if (c.puffs[j].dx + c.puffs[j].dz !== before[j]) moved = true;
    expect(moved).toBe(true);
    let puffs = 0;
    for (const cl of weather.clouds) puffs += cl.puffs.length;
    for (const z of weather.zones) puffs += z.deck.puffs.length;
    for (const s of weather.storms) puffs += s.deck.puffs.length;
    expect(weather.shadowCircles.length).toBe(puffs * 3);
  });
});

describe('Weather storms', () => {
  function stormNear() {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, turb: 0.5 });
    return { plane, weather, s: weather.storms[0] };
  }

  test('stormAt covers the full turbulence envelope', () => {
    const { weather, s } = stormNear();
    expect(weather.stormAt(s.x, s.z + s.core + 10)).toBe(s);
    expect(weather.stormAt(s.x, s.z + s.r - 10)).toBe(s);
    expect(weather.stormAt(s.x, s.z + s.r + 10)).toBe(null);
  });

  test('stormAt finds storms only inside their radius', () => {
    const { weather, s } = stormNear();
    expect(weather.stormAt(s.x, s.z)).toBe(s);
    expect(weather.stormAt(s.x + s.r + 100, s.z)).toBe(null);
  });

  test('storm deck sits high and dark-ready', () => {
    const { s } = stormNear();
    expect(s.deck.y).toBeGreaterThanOrEqual(1700);
    expect(s.deck.y).toBeLessThan(2100);
    for (const p of s.deck.puffs) expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(s.core * 0.75);
  });
});

describe('Weather shadow cells', () => {
  test('shadow cells index valid circle slots', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { cloud: 1, rain: 0.9, storm: 0.9 });
    const n = weather.shadowCircles.length / 3;
    let total = 0;
    for (const list of weather.shadowCells.values()) {
      for (const idx of list) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(n);
      }
      total += list.length;
    }
    expect(total).toBe(n);
  });
});

describe('Weather cells (field)', () => {
  test('ring around the plane is bounded and scalars stay in [0, 1]', () => {
    const { plane, weather } = make();
    step(weather, plane, 120);
    expect(weather.cells.size).toBeGreaterThan(0);
    expect(weather.cells.size).toBeLessThanOrEqual(121);
    const pcx = Math.floor(plane.x / Weather.CELL);
    const pcz = Math.floor(plane.z / Weather.CELL);
    for (const c of weather.cells.values()) {
      const gx = Math.round(c.cx / Weather.CELL);
      const gz = Math.round(c.cz / Weather.CELL);
      expect(Math.max(Math.abs(gx - pcx), Math.abs(gz - pcz))).toBeLessThanOrEqual(7);
      for (const v of [c.cloud, c.rain, c.storm, c.fog, c.turb]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(c.phase).toBeGreaterThanOrEqual(0);
      expect(c.phase).toBeLessThanOrEqual(1);
    }
  });

  test('same seed and same steps give identical cell scalars and features', () => {
    const a = new Weather(flat, lcg(5));
    const b = new Weather(flat, lcg(5));
    const pa = new Plane(flat);
    const pb = new Plane(flat);
    for (let i = 0; i < 240; i++) {
      a.update(1 / 60, pa);
      b.update(1 / 60, pb);
    }
    expect(a.cells.size).toBe(b.cells.size);
    for (const [k, ca] of a.cells) {
      const cb = b.cells.get(k);
      expect(cb).toBeDefined();
      expect(ca.cloud).toBe(cb.cloud);
      expect(ca.rain).toBe(cb.rain);
      expect(ca.storm).toBe(cb.storm);
      expect(ca.fog).toBe(cb.fog);
      expect(ca.turb).toBe(cb.turb);
    }
    expect(a.zones.length).toBe(b.zones.length);
    expect(a.storms.length).toBe(b.storms.length);
    expect(a.clouds.length).toBe(b.clouds.length);
  });

  test('different field seeds give different cell scalars', () => {
    const a = new Weather(flat, lcg(5));
    const b = new Weather(flat, lcg(6));
    expect(a.fieldSeed).not.toBe(b.fieldSeed);
    let diffs = 0;
    for (let i = 0; i < 20; i++) {
      const x = (i * 7 - 70) * Weather.CELL;
      const z = (i * -5 + 30) * Weather.CELL;
      if (a.fieldAt(x, z, 'cloud') !== b.fieldAt(x, z, 'cloud')) diffs++;
    }
    expect(diffs).toBeGreaterThan(15);
  });

  test('field evolves over time', () => {
    const { plane, weather } = make();
    weather.update(1 / 60, plane);
    const snap = new Map<number, number>();
    for (const [k, c] of weather.cells) snap.set(k, c.cloud + c.rain + c.storm + c.fog + c.turb);
    for (let i = 0; i < 36000; i++) weather.update(1 / 60, plane);
    let diffs = 0;
    for (const [k, v] of snap) {
      const c = weather.cells.get(k);
      if (c && c.cloud + c.rain + c.storm + c.fog + c.turb !== v) diffs++;
    }
    expect(diffs).toBeGreaterThan(0);
  });
});

describe('Weather field queries', () => {
  test('fieldAt is continuous across cell borders', () => {
    const { plane, weather } = make();
    step(weather, plane, 120);
    for (const sel of ['cloud', 'rain', 'storm', 'fog', 'turb'] as const) {
      for (let gx = -3; gx <= 3; gx++) {
        for (let gz = -3; gz <= 3; gz++) {
          const bx = gx * Weather.CELL;
          const bz = gz * Weather.CELL;
          expect(
            Math.abs(weather.fieldAt(bx - 1, bz, sel) - weather.fieldAt(bx + 1, bz, sel)),
          ).toBeLessThan(0.15);
          expect(
            Math.abs(weather.fieldAt(bx, bz - 1, sel) - weather.fieldAt(bx, bz + 1, sel)),
          ).toBeLessThan(0.15);
        }
      }
    }
  });

  test('turbAt stays in [0, 1]', () => {
    const { plane, weather } = make();
    step(weather, plane, 120);
    for (let x = -4000; x <= 4000; x += 977) {
      for (let z = -4000; z <= 4000; z += 613) {
        const t = weather.turbAt(x, z);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(1);
      }
    }
  });

  test('wind direction steers slowly with the macro field', () => {
    const { plane, weather } = make();
    const base = weather.windBase;
    step(weather, plane, 6000);
    const diff = weather.windDir - base;
    expect(Math.abs(diff)).toBeLessThanOrEqual(0.4);
    expect(Math.abs(diff)).toBeGreaterThan(0);
  });
});

describe('Weather.humidity', () => {
  test('stays in [0, 1] over a sampled grid', () => {
    const { weather } = make();
    for (let x = -4000; x <= 4000; x += 977) {
      for (let z = -4000; z <= 4000; z += 613) {
        const h = weather.humidity(x, z, 900);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThanOrEqual(1);
      }
    }
  });

  test('humidity is continuous along a line through cell centers', () => {
    const { plane, weather } = make();
    step(weather, plane, 120);
    weather.zones = [];
    let prev = weather.humidity(-3 * Weather.CELL, 0, 800);
    for (let x = -3 * Weather.CELL + 37; x <= 3 * Weather.CELL; x += 37) {
      const h = weather.humidity(x, 0, 800);
      expect(Math.abs(h - prev)).toBeLessThan(0.05);
      prev = h;
    }
  });

  test('rain zones raise humidity inside the circle', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    const zn = weather.zones[0];
    const before = weather.humidity(zn.x, zn.z, 500);
    weather.zones = [];
    const after = weather.humidity(zn.x, zn.z, 500);
    expect(before).toBeGreaterThan(after);
  });

  test('altitude adds humidity above 1500 m', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    const zn = weather.zones[0];
    const x = zn.x + zn.r + 400;
    expect(weather.humidity(x, zn.z, 2000)).toBeGreaterThan(weather.humidity(x, zn.z, 500));
  });
});
