import { describe, expect, test } from 'bun:test';
import { Plane } from '../src/core/plane.ts';
import { Weather } from '../src/core/weather.ts';

const flat = () => 0;

function make() {
  const plane = new Plane(flat);
  const weather = new Weather(flat);
  return { plane, weather };
}

describe('Weather constructor', () => {
  test('generates 70 clouds within bounds', () => {
    const { weather } = make();
    expect(weather.clouds.length).toBe(70);
    for (const c of weather.clouds) {
      expect(Math.abs(c.x)).toBeLessThanOrEqual(3200);
      expect(Math.abs(c.z)).toBeLessThanOrEqual(3200);
      expect(c.y).toBeGreaterThanOrEqual(800);
      expect(c.y).toBeLessThan(1400);
      expect(c.puffs.length).toBeGreaterThanOrEqual(3);
      expect(c.puffs.length).toBeLessThanOrEqual(5);
      for (const p of c.puffs) {
        expect(p.r).toBeGreaterThanOrEqual(120);
        expect(p.r).toBeLessThan(260);
      }
    }
  });

  test('shadow circles match puff count and radius', () => {
    const { weather } = make();
    let puffs = 0;
    for (const c of weather.clouds) puffs += c.puffs.length;
    for (const z of weather.zones) puffs += z.deck.puffs.length;
    for (const s of weather.storms) puffs += s.deck.puffs.length;
    expect(weather.shadowCircles.length).toBe(puffs * 3);
    let i = 0;
    for (const c of weather.clouds)
      for (const p of c.puffs) {
        expect(weather.shadowCircles[i]).toBeCloseTo(c.x + p.dx, 2);
        expect(weather.shadowCircles[i + 1]).toBeCloseTo(c.z + p.dz, 2);
        expect(weather.shadowCircles[i + 2]).toBeCloseTo(p.r * 0.9, 2);
        i += 3;
      }
    for (const z of weather.zones)
      for (const p of z.deck.puffs) {
        expect(weather.shadowCircles[i]).toBeCloseTo(z.deck.x + p.dx, 2);
        expect(weather.shadowCircles[i + 1]).toBeCloseTo(z.deck.z + p.dz, 2);
        expect(weather.shadowCircles[i + 2]).toBeCloseTo(p.r * 0.9, 2);
        i += 3;
      }
    for (const s of weather.storms)
      for (const p of s.deck.puffs) {
        expect(weather.shadowCircles[i]).toBeCloseTo(s.deck.x + p.dx, 2);
        expect(weather.shadowCircles[i + 1]).toBeCloseTo(s.deck.z + p.dz, 2);
        expect(weather.shadowCircles[i + 2]).toBeCloseTo(p.r * 0.9, 2);
        i += 3;
      }
  });

  test('shadow cells index valid circle slots', () => {
    const { weather } = make();
    let total = 0;
    for (const list of weather.shadowCells.values()) {
      for (const idx of list) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx * 3 + 2).toBeLessThan(weather.shadowCircles.length);
        total++;
      }
    }
    expect(total).toBe(weather.shadowCircles.length / 3);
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

  test('generates 2 rain zones with fogs and a cloud deck inside them', () => {
    const { weather } = make();
    expect(weather.zones.length).toBe(2);
    expect(weather.fogs.length).toBeGreaterThanOrEqual(16);
    expect(weather.fogs.length).toBeLessThanOrEqual(24);
    for (const z of weather.zones) {
      expect(z.r).toBeGreaterThanOrEqual(2000);
      expect(z.r).toBeLessThan(3500);
      expect(z.deck.puffs.length).toBeGreaterThanOrEqual(6);
      expect(z.deck.puffs.length).toBeLessThanOrEqual(8);
      expect(z.deck.y).toBeGreaterThanOrEqual(1300);
      expect(z.deck.y).toBeLessThan(1700);
      for (const p of z.deck.puffs) {
        expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(z.r * 0.55);
      }
    }
    for (const f of weather.fogs) {
      expect(f.r).toBeGreaterThanOrEqual(400);
      expect(f.r).toBeLessThan(900);
      expect(f.y).toBeGreaterThanOrEqual(60);
      expect(f.y).toBeLessThan(320);
      const inside = weather.zones.some((z) => (f.x - z.x) ** 2 + (f.z - z.z) ** 2 <= z.r * z.r);
      expect(inside).toBe(true);
    }
  });

  test('fog banks sit above terrain height', () => {
    const plane = new Plane(() => 0);
    const weather = new Weather(() => 500);
    for (const f of weather.fogs) expect(f.y).toBeGreaterThanOrEqual(560);
    expect(plane.x).toBe(0);
  });
});

describe('Weather rain zones', () => {
  test('zones drift with wind', () => {
    const { weather, plane } = make();
    const z = weather.zones[0];
    const bx = z.x,
      bz = z.z;
    weather.update(1, plane);
    const [wx, wz] = weather.windVec();
    expect(z.x).toBeCloseTo(bx + wx * 0.3, 6);
    expect(z.z).toBeCloseTo(bz + wz * 0.3, 6);
  });

  test('far zones respawn near the plane and carry their fogs and deck', () => {
    const { weather, plane } = make();
    const z = weather.zones[0];
    z.x = plane.x + 9000;
    z.z = plane.z;
    const fogs = weather.fogs.slice(z.fogFrom, z.fogFrom + z.fogCount);
    const before = fogs.map((f) => [f.x, f.z]);
    weather.update(1, plane);
    const d = Math.hypot(z.x - plane.x, z.z - plane.z);
    expect(d).toBeGreaterThanOrEqual(z.r + 1200);
    expect(d).toBeLessThanOrEqual(z.r + 3300);
    expect(z.deck.x).toBeCloseTo(z.x, 6);
    expect(z.deck.z).toBeCloseTo(z.z, 6);
    for (const other of [...weather.zones, ...weather.storms]) {
      if (other === z) continue;
      const od = Math.hypot(z.x - other.x, z.z - other.z);
      expect(od).toBeGreaterThanOrEqual(z.r + other.r + 1000);
    }
    const [wx, wz] = weather.windVec();
    const mx = z.x - (plane.x + 9000 + wx * 0.3);
    const mz = z.z - (plane.z + wz * 0.3);
    for (let i = 0; i < fogs.length; i++) {
      expect(fogs[i].x).toBeCloseTo(before[i][0] + mx, 6);
      expect(fogs[i].z).toBeCloseTo(before[i][1] + mz, 6);
    }
  });

  test('drops fall in world space, not camera space', () => {
    const { weather, plane } = make();
    const z = weather.zones[0];
    plane.x = z.x;
    plane.z = z.z;
    plane.y = 400;
    weather.update(1, plane);
    expect(z.drops.length).toBe(150);
    const snapshot = z.drops.map((d) => [d.x, d.y, d.z, d.spd]);
    plane.x += 30;
    plane.z += 30;
    plane.y += 5;
    weather.update(0.016, plane);
    const [wx, wz] = weather.windVec();
    let kept = 0;
    for (let i = 0; i < z.drops.length; i++) {
      const d = z.drops[i],
        s = snapshot[i];
      if (d.spd === s[3] && Math.abs(d.x - (s[0] + wx * 0.016)) < 1e-6) {
        kept++;
        expect(d.y).toBeCloseTo(s[1] - s[3] * 0.016, 6);
        expect(d.z).toBeCloseTo(s[2] + wz * 0.016, 6);
      }
    }
    expect(kept).toBeGreaterThan(100);
  });

  test('drops stay around the plane with doubled fall speeds', () => {
    const { weather, plane } = make();
    const z = weather.zones[0];
    plane.x = z.x;
    plane.z = z.z;
    plane.y = 400;
    weather.update(1, plane);
    for (const d of z.drops) {
      expect(d.spd).toBeGreaterThanOrEqual(60);
      expect(d.spd).toBeLessThan(92);
      expect(Math.hypot(d.x - plane.x, d.z - plane.z)).toBeLessThanOrEqual(320);
      expect(d.y).toBeLessThanOrEqual(plane.y + 160);
    }
    const st = weather.storms[0];
    plane.x = st.x;
    plane.z = st.z;
    weather.update(1, plane);
    expect(st.drops.length).toBe(220);
    for (const d of st.drops) {
      expect(d.spd).toBeGreaterThanOrEqual(88);
      expect(d.spd).toBeLessThan(128);
    }
  });

  test('drops spawn inside the zone when the plane is nearby but outside', () => {
    const { weather, plane } = make();
    const z = weather.zones[0];
    plane.x = z.x + z.r + 300;
    plane.z = z.z;
    plane.y = 400;
    weather.update(1, plane);
    expect(z.drops.length).toBe(150);
    for (const d of z.drops) {
      expect(Math.hypot(d.x - z.x, d.z - z.z)).toBeLessThan(z.r);
    }
  });

  test('drops keep falling and stay inside the zone when the plane leaves', () => {
    const { weather, plane } = make();
    const z = weather.zones[0];
    plane.x = z.x;
    plane.z = z.z;
    plane.y = 400;
    weather.update(1, plane);
    const before = z.drops.map((d) => d.y);
    plane.x = z.x + z.r + 200;
    weather.update(1, plane);
    let fell = 0;
    for (let i = 0; i < z.drops.length; i++) {
      const d = z.drops[i];
      expect(Math.hypot(d.x - z.x, d.z - z.z)).toBeLessThanOrEqual(z.r + 30);
      if (d.y < before[i]) fell++;
    }
    expect(fell).toBeGreaterThan(0);
  });
});

describe('Weather.update', () => {
  test('advances time', () => {
    const { plane, weather } = make();
    weather.update(0.016, plane);
    weather.update(0.016, plane);
    expect(weather.t).toBeCloseTo(0.032, 10);
  });

  test('nearby flocks drift slowly', () => {
    const { plane, weather } = make();
    const f = weather.flocks[0];
    f.x = plane.x + 100;
    f.z = plane.z + 100;
    const x0 = f.x;
    const z0 = f.z;
    weather.update(0.016, plane);
    const moved = Math.hypot(f.x - x0, f.z - z0);
    expect(moved).toBeLessThan(1);
  });

  test('far flocks respawn near the plane, facing it', () => {
    const { plane, weather } = make();
    for (const f of weather.flocks) {
      f.x = plane.x + 90000;
      f.z = plane.z + 90000;
    }
    weather.update(0.016, plane);
    for (const f of weather.flocks) {
      const d = Math.hypot(f.x - plane.x, f.z - plane.z);
      expect(d).toBeGreaterThanOrEqual(1500);
      expect(d).toBeLessThanOrEqual(2700);
      expect(f.y).toBeGreaterThanOrEqual(150);
      expect(f.y).toBeLessThan(650);
      const toward = Math.atan2(plane.z - f.z, plane.x - f.x);
      let diff = f.a - toward;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      expect(Math.abs(diff)).toBeLessThanOrEqual(0.6);
    }
  });
});

describe('Weather wind', () => {
  test('wind speed in range and windVec matches speed', () => {
    const { weather } = make();
    expect(weather.windSpd).toBeGreaterThanOrEqual(2);
    expect(weather.windSpd).toBeLessThan(12);
    const [wx, wz] = weather.windVec();
    expect(Math.hypot(wx, wz)).toBeCloseTo(weather.windSpd, 6);
  });

  test('clouds drift with the wind and shadow circles follow', () => {
    const { plane, weather } = make();
    const [wx, wz] = weather.windVec();
    const c = weather.clouds[0];
    const x0 = c.x;
    const z0 = c.z;
    weather.update(1, plane);
    expect(c.x - x0).toBeCloseTo(wx, 6);
    expect(c.z - z0).toBeCloseTo(wz, 6);
    expect(weather.shadowCircles[0]).toBeCloseTo(c.x + c.puffs[0].dx, 3);
    expect(weather.shadowCircles[1]).toBeCloseTo(c.z + c.puffs[0].dz, 3);
  });
});

describe('Weather storms', () => {
  test('generates 2 storms with sane radii and a cloud deck', () => {
    const { weather } = make();
    expect(weather.storms.length).toBe(2);
    for (const s of weather.storms) {
      expect(s.r).toBeGreaterThanOrEqual(2500);
      expect(s.r).toBeLessThan(4500);
      expect(s.core).toBeGreaterThanOrEqual(800);
      expect(s.core).toBeLessThan(1500);
      expect(s.core).toBeLessThan(s.r);
      expect(s.deck.puffs.length).toBeGreaterThanOrEqual(8);
      expect(s.deck.puffs.length).toBeLessThanOrEqual(11);
      expect(s.deck.y).toBeGreaterThanOrEqual(1700);
      expect(s.deck.y).toBeLessThan(2100);
    }
  });

  test('stormAt covers the full turbulence envelope', () => {
    const { weather } = make();
    const s = weather.storms[0];
    expect(weather.stormAt(s.x + s.core + 10, s.z)).toBe(s);
    expect(weather.stormAt(s.x + s.r - 10, s.z)).toBe(s);
    expect(weather.stormAt(s.x + s.r + 10, s.z)).toBeNull();
  });

  test('stormAt finds storms only inside their radius', () => {
    const { weather } = make();
    weather.storms = [
      { x: 0, z: 0, r: 300, core: 150, drops: [] },
      { x: 1000, z: 0, r: 300, core: 150, drops: [] },
      { x: 0, z: 1000, r: 300, core: 150, drops: [] },
    ];
    const s = weather.storms[0];
    expect(weather.stormAt(s.x, s.z)).toBe(s);
    expect(weather.stormAt(s.x + s.r + 50, s.z)).toBeNull();
  });

  test('far storms respawn near the plane', () => {
    const { plane, weather } = make();
    for (const s of weather.storms) {
      s.x = plane.x + 90000;
      s.z = plane.z + 90000;
    }
    weather.update(0.016, plane);
    for (const s of weather.storms) {
      const d = Math.hypot(s.x - plane.x, s.z - plane.z);
      expect(d).toBeGreaterThanOrEqual(s.r + 1700);
      expect(d).toBeLessThanOrEqual(s.r + 3800);
    }
  });

  test('weather circles never overlap and keep a 1 km edge gap', () => {
    const { weather } = make();
    const feats = [...weather.zones, ...weather.storms];
    for (let i = 0; i < feats.length; i++) {
      for (let j = i + 1; j < feats.length; j++) {
        const d = Math.hypot(feats[i].x - feats[j].x, feats[i].z - feats[j].z);
        expect(d).toBeGreaterThanOrEqual(feats[i].r + feats[j].r + 1000);
      }
    }
  });

  test('respawns keep weather circles apart from each other', () => {
    const { plane, weather } = make();
    for (const zn of weather.zones) {
      zn.x = plane.x + 90000;
      zn.z = plane.z + 90000;
    }
    for (const s of weather.storms) {
      s.x = plane.x + 90000;
      s.z = plane.z + 90000;
    }
    weather.update(0.016, plane);
    const feats = [...weather.zones, ...weather.storms];
    for (let i = 0; i < feats.length; i++) {
      for (let j = i + 1; j < feats.length; j++) {
        const d = Math.hypot(feats[i].x - feats[j].x, feats[i].z - feats[j].z);
        expect(d).toBeGreaterThanOrEqual(feats[i].r + feats[j].r + 1000);
      }
    }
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

  test('rain zones raise humidity inside the circle', () => {
    const { weather } = make();
    const zn = weather.zones[0];
    const before = weather.humidity(zn.x, zn.z, 500);
    weather.zones = [];
    const after = weather.humidity(zn.x, zn.z, 500);
    expect(before).toBeGreaterThan(after);
  });

  test('altitude adds humidity above 1500 m', () => {
    const { weather } = make();
    const zn = weather.zones[0];
    const x = zn.x + zn.r + 400;
    expect(weather.humidity(x, zn.z, 2000)).toBeGreaterThan(weather.humidity(x, zn.z, 500));
  });
});

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('Weather cells', () => {
  test('ring around the plane is bounded and scalars stay in [0, 1]', () => {
    const { plane, weather } = make();
    for (let i = 0; i < 120; i++) weather.update(1 / 60, plane);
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

  test('cells far from the plane are dropped', () => {
    const { plane, weather } = make();
    weather.update(1 / 60, plane);
    expect(weather.cells.size).toBeGreaterThan(0);
    plane.x = 9000;
    plane.z = 9000;
    for (let i = 0; i < 10; i++) weather.update(1 / 60, plane);
    const pcx = Math.floor(plane.x / Weather.CELL);
    const pcz = Math.floor(plane.z / Weather.CELL);
    for (const c of weather.cells.values()) {
      const gx = Math.round(c.cx / Weather.CELL);
      const gz = Math.round(c.cz / Weather.CELL);
      expect(Math.max(Math.abs(gx - pcx), Math.abs(gz - pcz))).toBeLessThanOrEqual(7);
    }
  });

  test('same seed and same steps give identical cell scalars', () => {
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
