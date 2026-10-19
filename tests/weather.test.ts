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

function cellAt(weather: Weather, at: [number, number]): WeatherCell | undefined {
  return weather.cells.get(Weather.cellKey(at[0], at[1]));
}

function liveDrops(drops: { spd: number }[]): number {
  let live = 0;
  for (const d of drops) if (d.spd > 0) live++;
  return live;
}

function decks(weather: Weather): object[] {
  const out: object[] = [];
  for (const c of weather.cells.values()) {
    if (c.cloudDeck) out.push(c.cloudDeck);
    if (c.rainDeck) out.push(c.rainDeck);
    if (c.stormDeck) out.push(c.stormDeck);
    if (c.fogDeck) out.push(c.fogDeck);
  }
  return out;
}

describe('Weather constructor', () => {
  test('starts empty until cells seed', () => {
    const { plane, weather } = make();
    expect(weather.cells.size).toBe(0);
    expect(weather.rainDrops.length).toBe(0);
    expect(weather.stormDrops.length).toBe(0);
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

describe('Weather cell decks', () => {
  test('storm cell grows a grid-anchored storm deck with hysteresis', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, turb: 0.5 });
    const cell = cellAt(weather, [plane.x, plane.z]);
    expect(cell?.stormFade).toBeGreaterThan(0);
    expect(cell?.stormFade).toBeLessThan(1);
    const deck = cell?.stormDeck;
    expect(deck).not.toBeNull();
    expect(Math.abs(deck!.x - cell!.cx)).toBeLessThanOrEqual(Weather.CELL * 0.35);
    expect(Math.abs(deck!.z - cell!.cz)).toBeLessThanOrEqual(Weather.CELL * 0.35);
    expect(deck!.y).toBeGreaterThanOrEqual(1700);
    expect(deck!.y).toBeLessThan(2100);
    expect(deck!.puffs.length).toBeGreaterThanOrEqual(8);
    expect(deck!.puffs.length).toBeLessThanOrEqual(12);
    for (const p of deck!.puffs)
      expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(Weather.CELL * 0.55);
    forceCells(weather, [plane.x, plane.z], { storm: 0.58 });
    step(weather, plane, 31);
    expect(cellAt(weather, [plane.x, plane.z])?.stormDeck).not.toBeNull();
    forceCells(weather, [plane.x, plane.z], { storm: 0.2 });
    step(weather, plane, 420);
    const dead = cellAt(weather, [plane.x, plane.z]);
    expect(dead?.stormFade).toBe(0);
    expect(dead?.stormDeck).toBeNull();
  });

  test('rain cell grows a cell-anchored deck with hysteresis', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    const cell = cellAt(weather, [plane.x, plane.z]);
    expect(cell?.rainFade).toBeGreaterThan(0);
    expect(cell?.rainFade).toBeLessThan(1);
    const deck = cell?.rainDeck;
    expect(deck).not.toBeNull();
    expect(Math.abs(deck!.x - cell!.cx)).toBeLessThanOrEqual(Weather.CELL * 0.35);
    expect(Math.abs(deck!.z - cell!.cz)).toBeLessThanOrEqual(Weather.CELL * 0.35);
    for (const p of deck!.puffs)
      expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(Weather.CELL * 0.55);
    forceCells(weather, [plane.x, plane.z], { rain: 0.5 });
    step(weather, plane, 31);
    expect(cellAt(weather, [plane.x, plane.z])?.rainDeck).not.toBeNull();
    forceCells(weather, [plane.x, plane.z], { rain: 0.4 });
    step(weather, plane, 420);
    const dead = cellAt(weather, [plane.x, plane.z]);
    expect(dead?.rainFade).toBe(0);
    expect(dead?.rainDeck).toBeNull();
  });

  test('fog cell grows a ground-level fog deck', () => {
    const plane = new Plane(() => 500);
    const weather = new Weather(() => 500, lcg(3));
    weather.fieldEnabled = false;
    step(weather, plane, 1);
    forceCells(weather, [plane.x, plane.z], { fog: 0.9 });
    step(weather, plane, 31);
    const cell = cellAt(weather, [plane.x, plane.z]);
    expect(cell?.fogFade).toBeGreaterThan(0);
    expect(cell?.fogFade).toBeLessThan(1);
    const deck = cell?.fogDeck;
    expect(deck).not.toBeNull();
    expect(deck!.y).toBeGreaterThanOrEqual(560);
    expect(deck!.y).toBeLessThan(820);
    expect(deck!.puffs.length).toBeGreaterThanOrEqual(3);
    expect(deck!.puffs.length).toBeLessThanOrEqual(6);
    for (const p of deck!.puffs)
      expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(Weather.CELL * 0.55);
  });

  test('cloud cell grows a cloud deck that advects and wraps inside the cell', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { cloud: 1 });
    const cell = cellAt(weather, [plane.x, plane.z]);
    const deck = cell?.cloudDeck;
    expect(deck).not.toBeNull();
    expect(deck!.puffs.length).toBe(6);
    const before = deck!.puffs.map((p) => p.dx);
    step(weather, plane, 600);
    let moved = 0;
    for (let j = 0; j < deck!.puffs.length; j++) {
      if (deck!.puffs[j].dx !== before[j]) moved++;
      expect(Math.abs(deck!.puffs[j].dx)).toBeLessThanOrEqual(Weather.CELL / 2 + 1);
      expect(Math.abs(deck!.puffs[j].dz)).toBeLessThanOrEqual(Weather.CELL / 2 + 1);
    }
    expect(moved).toBeGreaterThan(0);
  });

  test('storm suppresses fog decks in the same cell', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, fog: 0.9 });
    const cell = cellAt(weather, [plane.x, plane.z]);
    expect(cell?.stormDeck).not.toBeNull();
    expect(cell?.fogDeck).toBeNull();
    expect(cell?.fogFade).toBe(0);
  });
});

describe('Weather cell lifecycle', () => {
  test('storm decks fade in over ~8 s', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    const cell = cellAt(weather, [plane.x, plane.z]);
    expect(cell?.stormFade).toBeLessThan(1);
    step(weather, plane, 480);
    expect(cellAt(weather, [plane.x, plane.z])?.stormFade).toBeGreaterThanOrEqual(0.99);
  });

  test('hysteresis: mild dip below spawn threshold does not kill the deck', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    forceCells(weather, [plane.x, plane.z], { storm: 0.58 });
    step(weather, plane, 600);
    expect(cellAt(weather, [plane.x, plane.z])?.stormDeck).not.toBeNull();
  });

  test('deck below despawn threshold dies, fades out and is removed', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    const cell = cellAt(weather, [plane.x, plane.z]);
    const deck = cell?.stormDeck;
    expect(deck).not.toBeNull();
    forceCells(weather, [plane.x, plane.z], { storm: 0.2 });
    step(weather, plane, 31);
    expect(cellAt(weather, [plane.x, plane.z])?.stormFade).toBeLessThan(1);
    step(weather, plane, 360);
    expect(cellAt(weather, [plane.x, plane.z])?.stormDeck).toBeNull();
  });

  test('fade decreases monotonically while dying', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9 });
    step(weather, plane, 600);
    forceCells(weather, [plane.x, plane.z], { storm: 0.2 });
    step(weather, plane, 31);
    let prev = cellAt(weather, [plane.x, plane.z])?.stormFade ?? 0;
    for (let i = 0; i < 300; i++) {
      weather.update(1 / 60, plane);
      const fade = cellAt(weather, [plane.x, plane.z])?.stormFade ?? 0;
      expect(fade).toBeLessThanOrEqual(prev + 1e-9);
      prev = fade;
    }
  });

  test('no flicker: deck count changes bounded and lifetimes respect fade', () => {
    const { plane, weather } = make();
    step(weather, plane, 120);
    const firstSeen = new Map<object, number>();
    let prev = new Set<object>(decks(weather));
    for (let s = 1; s <= 600; s++) {
      weather.update(1 / 60, plane);
      const cur = new Set<object>(decks(weather));
      for (const f of cur) if (!firstSeen.has(f)) firstSeen.set(f, s);
      for (const f of prev)
        if (!cur.has(f) && firstSeen.has(f))
          expect(s - firstSeen.get(f)!).toBeGreaterThanOrEqual(360);
      expect(Math.abs(cur.size - prev.size)).toBeLessThanOrEqual(32);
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

describe('Weather rain drops (field)', () => {
  function rainNear() {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    step(weather, plane, 480);
    return { plane, weather };
  }

  test('drop count scales with local rain intensity', () => {
    const { plane, weather } = rainNear();
    expect(liveDrops(weather.rainDrops)).toBe(180);
    forceCells(weather, [plane.x, plane.z], { rain: 0.6 });
    step(weather, plane, 31);
    expect(liveDrops(weather.rainDrops)).toBe(120);
    forceCells(weather, [plane.x, plane.z], { rain: 0.4 });
    step(weather, plane, 31);
    expect(liveDrops(weather.rainDrops)).toBe(0);
  });

  test('drops die out when the plane leaves the rain field', () => {
    const { plane, weather } = rainNear();
    step(weather, plane, 60);
    expect(liveDrops(weather.rainDrops)).toBe(180);
    plane.x += 5000;
    step(weather, plane, 1);
    expect(liveDrops(weather.rainDrops)).toBe(0);
  });

  test('drop speeds in range and drops stay near the plane', () => {
    const { plane, weather } = rainNear();
    step(weather, plane, 120);
    let live = 0;
    for (const d of weather.rainDrops) {
      if (d.spd === 0) continue;
      live++;
      expect(d.spd).toBeGreaterThanOrEqual(60);
      expect(d.spd).toBeLessThan(92);
      expect(Math.hypot(d.x - plane.x, d.z - plane.z)).toBeLessThanOrEqual(370);
      expect(d.y).toBeLessThanOrEqual(plane.y + 160);
    }
    expect(live).toBe(180);
  });

  test('storm field keeps a heavier drop pool', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { storm: 0.9, turb: 0.5 });
    step(weather, plane, 600);
    let live = 0;
    for (const d of weather.stormDrops) {
      if (d.spd === 0) continue;
      live++;
      expect(d.spd).toBeGreaterThanOrEqual(88);
      expect(d.spd).toBeLessThan(128);
    }
    expect(live).toBe(198);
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

  test('cloud puffs drift with the wind', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { cloud: 1 });
    const deck = cellAt(weather, [plane.x, plane.z])?.cloudDeck;
    expect(deck).not.toBeNull();
    const before = deck!.puffs.map((p) => p.dx + p.dz);
    step(weather, plane, 1);
    let moved = false;
    for (let j = 0; j < deck!.puffs.length; j++)
      if (deck!.puffs[j].dx + deck!.puffs[j].dz !== before[j]) moved = true;
    expect(moved).toBe(true);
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

  test('same seed and same steps give identical cell scalars and decks', () => {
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
    expect(a.rainDrops.length).toBe(b.rainDrops.length);
    expect(a.stormDrops.length).toBe(b.stormDrops.length);
    expect(decks(a).length).toBe(decks(b).length);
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
    let prev = weather.humidity(-3 * Weather.CELL, 0, 800);
    for (let x = -3 * Weather.CELL + 37; x <= 3 * Weather.CELL; x += 37) {
      const h = weather.humidity(x, 0, 800);
      expect(Math.abs(h - prev)).toBeLessThan(0.05);
      prev = h;
    }
  });

  test('rain field raises humidity where the field rains', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    const before = weather.humidity(plane.x, plane.z, 500);
    forceCells(weather, [plane.x, plane.z], { rain: 0 });
    const after = weather.humidity(plane.x, plane.z, 500);
    expect(before).toBeGreaterThan(after);
  });

  test('altitude adds humidity above 1500 m', () => {
    const { plane, weather } = makeForced();
    spawnAt(weather, plane, { rain: 0.9 });
    expect(weather.humidity(plane.x, plane.z, 2000)).toBeGreaterThan(
      weather.humidity(plane.x, plane.z, 500),
    );
  });
});
