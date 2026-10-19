import { clamp, fbm3, hash } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Cloud, CloudPuff, Flock, RainDrop, Vec2, WeatherCell } from './types.ts';

export class Weather {
  public static readonly CELL = 1024;
  private height: (x: number, z: number) => number;
  private rand: () => number;
  public rainDrops: RainDrop[] = [];
  public stormDrops: RainDrop[] = [];
  public flocks: Flock[] = [];
  public cells: Map<number, WeatherCell> = new Map();
  public fieldEnabled = true;
  public fieldSeed: number;
  public windDir = 0;
  public windBase = 0;
  public windSpd = 0;
  public t = 0;
  private evalTick = 0;

  constructor(height: (x: number, z: number) => number, rand: () => number = Math.random) {
    this.height = height;
    this.rand = rand;
    this.fieldSeed = (this.rand() * 0x7fffffff) | 0;
    this.windDir = this.rand() * Math.PI * 2;
    this.windBase = this.windDir;
    this.windSpd = 2 + this.rand() * 10;
    for (let i = 0; i < 4; i++) {
      const n = 7 + Math.floor(this.rand() * 6);
      const ph: number[] = [];
      for (let j = 0; j < n; j++) ph.push(this.rand() * Math.PI * 2);
      this.flocks.push({
        x: (this.rand() * 2 - 1) * 2800,
        z: (this.rand() * 2 - 1) * 2800,
        y: 250 + this.rand() * 650,
        a: this.rand() * Math.PI * 2,
        spd: 14 + this.rand() * 10,
        n,
        ph,
      });
    }
  }

  public seed(x: number, z: number): void {
    this.updateCells(x, z, 0);
  }

  private makeDeck(
    x: number,
    z: number,
    y: number,
    n: number,
    puffR: number,
    spread: number,
  ): Cloud {
    const puffs: CloudPuff[] = [];
    for (let j = 0; j < n; j++) {
      const a = this.rand() * Math.PI * 2,
        d = Math.sqrt(this.rand()) * spread;
      puffs.push({
        dx: Math.cos(a) * d,
        dy: (this.rand() * 2 - 1) * 40,
        dz: Math.sin(a) * d,
        r: puffR * (0.7 + this.rand() * 0.6),
      });
    }
    return { x, y, z, puffs };
  }

  public windVec(): Vec2 {
    return [Math.sin(this.windDir) * this.windSpd, Math.cos(this.windDir) * this.windSpd];
  }

  private cellScalar(
    gx: number,
    gz: number,
    sel: 'cloud' | 'rain' | 'storm' | 'fog' | 'turb',
  ): number {
    const c = this.cells.get(gx * 8192 + gz);
    if (c) return c[sel];
    if (!this.fieldEnabled) return 0;
    const tmp = this.makeCell(gx, gz);
    this.evalCell(tmp);
    return tmp[sel];
  }

  public fieldAt(x: number, z: number, sel: 'cloud' | 'rain' | 'storm' | 'fog' | 'turb'): number {
    const gx = Math.floor(x / Weather.CELL);
    const gz = Math.floor(z / Weather.CELL);
    const fx = x / Weather.CELL - gx;
    const fz = z / Weather.CELL - gz;
    const a = this.cellScalar(gx, gz, sel),
      b = this.cellScalar(gx + 1, gz, sel);
    const c = this.cellScalar(gx, gz + 1, sel),
      d = this.cellScalar(gx + 1, gz + 1, sel);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }

  public turbAt(x: number, z: number): number {
    return this.fieldAt(x, z, 'turb');
  }

  public humidity(x: number, z: number, y: number): number {
    const rainB = this.fieldAt(x, z, 'rain');
    const cloudB = this.fieldAt(x, z, 'cloud');
    let h = 0.15 + 0.85 * Math.min(1, rainB * 0.85 + cloudB * 0.4);
    if (y > 1500) h += 0.25;
    return Math.min(1, Math.max(0, h));
  }

  public static cellKey(x: number, z: number): number {
    return Math.floor(x / Weather.CELL) * 8192 + Math.floor(z / Weather.CELL);
  }

  private makeCell(gx: number, gz: number): WeatherCell {
    return {
      key: gx * 8192 + gz,
      cx: gx * Weather.CELL,
      cz: gz * Weather.CELL,
      cloud: 0,
      rain: 0,
      storm: 0,
      fog: 0,
      turb: 0,
      phase: hash(gx, gz, this.fieldSeed),
      cloudFade: 0,
      rainFade: 0,
      stormFade: 0,
      fogFade: 0,
      cloudDeck: null,
      rainDeck: null,
      stormDeck: null,
      fogDeck: null,
      dying: false,
    };
  }

  private evalCell(cell: WeatherCell): void {
    const [wx, wz] = this.windVec();
    const px = cell.cx - wx * this.t * 0.3;
    const pz = cell.cz - wz * this.t * 0.3;
    const macro = fbm3(px * 0.00012, pz * 0.00012, this.t * 0.0004, 3, this.fieldSeed);
    const meso = fbm3(px * 0.0006, pz * 0.0006, this.t * 0.002, 4, this.fieldSeed);
    const micro = fbm3(px * 0.0025, pz * 0.0025, this.t * 0.006, 3, this.fieldSeed);
    const activity = clamp(macro * 1.35 - 0.35, 0, 1) * (0.45 + 0.55 * meso);
    cell.cloud = clamp(activity * 1.25 + micro * 0.25 - 0.15, 0, 1);
    cell.rain = clamp((activity - 0.55) * 2.6, 0, 1);
    cell.storm = clamp((meso - 0.62) * 3.2 * clamp(macro * 1.4 - 0.2, 0, 1), 0, 1);
    cell.fog = clamp((0.42 - macro) * 1.8, 0, 1) * clamp(0.7 - activity, 0, 1);
    cell.turb = clamp((activity - 0.5) * 1.6 + cell.storm * 0.5, 0, 1);
  }

  private updateCells(px: number, pz: number, dt: number): void {
    this.evalTick++;
    const [wx, wz] = this.windVec();
    const pcx = Math.floor(px / Weather.CELL);
    const pcz = Math.floor(pz / Weather.CELL);
    for (let dz = -5; dz <= 5; dz++) {
      for (let dx = -5; dx <= 5; dx++) {
        const gx = pcx + dx,
          gz = pcz + dz;
        const key = gx * 8192 + gz;
        if (this.cells.has(key)) continue;
        const cell = this.makeCell(gx, gz);
        this.cells.set(key, cell);
        if (this.fieldEnabled) this.evalCell(cell);
      }
    }
    const slot = ((this.evalTick % 30) + 30) % 30;
    for (const [key, cell] of this.cells) {
      const gx = Math.round(cell.cx / Weather.CELL);
      const gz = Math.round(cell.cz / Weather.CELL);
      if (Math.max(Math.abs(gx - pcx), Math.abs(gz - pcz)) > 7) cell.dying = true;
      if (((key % 30) + 30) % 30 === slot) {
        if (this.fieldEnabled) this.evalCell(cell);
      }
      this.syncCell(cell, dt, wx, wz);
    }
  }

  private cellJitter(cell: WeatherCell): [number, number] {
    const gx = Math.round(cell.cx / Weather.CELL);
    const gz = Math.round(cell.cz / Weather.CELL);
    const jx = (hash(gx * 7 + 11, gz * 13 + 3, this.fieldSeed) - 0.5) * Weather.CELL * 0.6;
    const jz = (hash(gx * 13 + 5, gz * 7 + 17, this.fieldSeed) - 0.5) * Weather.CELL * 0.6;
    return [jx, jz];
  }

  private syncCell(cell: WeatherCell, dt: number, wx: number, wz: number): void {
    if (cell.dying || cell.cloud < 0.27) cell.cloudFade = Math.max(0, cell.cloudFade - dt / 6);
    else if (cell.cloud > 0.35) cell.cloudFade = Math.min(1, cell.cloudFade + dt / 8);
    if (cell.cloudFade > 0) {
      if (!cell.cloudDeck) {
        const target = Math.max(1, Math.round(cell.cloud * 6));
        const puffs: CloudPuff[] = [];
        for (let j = 0; j < target; j++) puffs.push(this.makePuff());
        cell.cloudDeck = { x: cell.cx, y: 800 + 600 * cell.cloud, z: cell.cz, puffs };
      } else {
        const deck = cell.cloudDeck;
        const target = Math.max(1, Math.round(cell.cloud * 6));
        while (deck.puffs.length < target) deck.puffs.push(this.makePuff());
        while (deck.puffs.length > target + 2) deck.puffs.pop();
        for (const p of deck.puffs) {
          p.dx += wx * dt;
          p.dz += wz * dt;
          if (p.dx > Weather.CELL / 2) p.dx -= Weather.CELL;
          else if (p.dx < -Weather.CELL / 2) p.dx += Weather.CELL;
          if (p.dz > Weather.CELL / 2) p.dz -= Weather.CELL;
          else if (p.dz < -Weather.CELL / 2) p.dz += Weather.CELL;
        }
      }
    } else if (cell.cloudDeck) {
      cell.cloudDeck = null;
    }

    if (cell.dying || cell.rain < 0.47) cell.rainFade = Math.max(0, cell.rainFade - dt / 6);
    else if (cell.rain > 0.55) cell.rainFade = Math.min(1, cell.rainFade + dt / 8);
    if (cell.rainFade > 0 && !cell.rainDeck) {
      const [jx, jz] = this.cellJitter(cell);
      cell.rainDeck = this.makeDeck(
        cell.cx + jx,
        cell.cz + jz,
        1300 + 400 * cell.rain,
        6 + Math.round(cell.rain * 3),
        220 + 180 * cell.rain,
        Weather.CELL * 0.55,
      );
    } else if (cell.rainFade <= 0 && cell.rainDeck) {
      cell.rainDeck = null;
    }

    if (cell.dying || cell.storm < 0.54) cell.stormFade = Math.max(0, cell.stormFade - dt / 6);
    else if (cell.storm > 0.62) cell.stormFade = Math.min(1, cell.stormFade + dt / 8);
    if (cell.stormFade > 0 && !cell.stormDeck) {
      const [jx, jz] = this.cellJitter(cell);
      cell.stormDeck = this.makeDeck(
        cell.cx + jx,
        cell.cz + jz,
        1700 + 400 * cell.storm,
        8 + Math.round(cell.storm * 4),
        300 + 250 * cell.storm,
        Weather.CELL * 0.55,
      );
    } else if (cell.stormFade <= 0 && cell.stormDeck) {
      cell.stormDeck = null;
    }

    if (cell.dying || cell.fog < 0.52 || cell.stormFade > 0)
      cell.fogFade = Math.max(0, cell.fogFade - dt / 6);
    else if (cell.fog > 0.6) cell.fogFade = Math.min(1, cell.fogFade + dt / 8);
    if (cell.fogFade > 0 && !cell.fogDeck) {
      const [jx, jz] = this.cellJitter(cell);
      const x = cell.cx + jx,
        z = cell.cz + jz;
      cell.fogDeck = this.makeDeck(
        x,
        z,
        Math.max(this.height(x, z), 0) + 60 + cell.phase * 260,
        3 + Math.round(cell.fog * 3),
        220 + 180 * cell.fog,
        Weather.CELL * 0.55,
      );
    } else if (cell.fogFade <= 0 && cell.fogDeck) {
      cell.fogDeck = null;
    }

    if (
      cell.dying &&
      cell.cloudFade <= 0 &&
      cell.rainFade <= 0 &&
      cell.stormFade <= 0 &&
      cell.fogFade <= 0 &&
      !cell.cloudDeck &&
      !cell.rainDeck &&
      !cell.stormDeck &&
      !cell.fogDeck
    )
      this.cells.delete(cell.key);
  }

  private makePuff(): CloudPuff {
    return {
      dx: (this.rand() - 0.5) * Weather.CELL * 0.9,
      dy: (this.rand() - 0.5) * 80,
      dz: (this.rand() - 0.5) * Weather.CELL * 0.9,
      r: 120 + this.rand() * 140,
    };
  }

  public update(dt: number, plane: Plane): void {
    this.t += dt;
    if (this.fieldEnabled) {
      const bwx = Math.sin(this.windBase) * this.windSpd;
      const bwz = Math.cos(this.windBase) * this.windSpd;
      const px = plane.x - bwx * this.t * 0.3;
      const pz = plane.z - bwz * this.t * 0.3;
      const macro = fbm3(px * 0.00012, pz * 0.00012, this.t * 0.0004, 3, this.fieldSeed);
      this.windDir = this.windBase + (macro - 0.5) * 0.8;
    }
    this.updateCells(plane.x, plane.z, dt);
    const [wx, wz] = this.windVec();
    const rv = this.fieldAt(plane.x, plane.z, 'rain');
    const rainTarget = rv > 0.5 ? Math.round(200 * rv) : 0;
    this.maintainDrops(
      this.rainDrops,
      plane,
      dt,
      wx,
      wz,
      plane.x,
      plane.z,
      340,
      340,
      60,
      92,
      rainTarget,
      1,
    );
    const sv = this.fieldAt(plane.x, plane.z, 'storm');
    const stormTarget = sv > 0.5 ? Math.round(220 * sv) : 0;
    this.maintainDrops(
      this.stormDrops,
      plane,
      dt,
      wx,
      wz,
      plane.x,
      plane.z,
      340,
      340,
      88,
      128,
      stormTarget,
      1,
    );
    for (const f of this.flocks) {
      f.a += Math.sin(this.t * 0.4 + f.x * 0.001) * 0.25 * dt;
      f.x += Math.cos(f.a) * f.spd * dt;
      f.z += Math.sin(f.a) * f.spd * dt;
      const fx = f.x - plane.x,
        fz = f.z - plane.z;
      if (fx * fx + fz * fz > 4500 * 4500) {
        const a2 = this.rand() * Math.PI * 2,
          d2 = 1500 + this.rand() * 1200;
        f.x = plane.x + Math.cos(a2) * d2;
        f.z = plane.z + Math.sin(a2) * d2;
        f.y = Math.max(this.height(f.x, f.z), 0) + 150 + this.rand() * 500;
        f.a = Math.atan2(plane.z - f.z, plane.x - f.x) + (this.rand() - 0.5) * 1.2;
      }
    }
  }

  private maintainDrops(
    drops: RainDrop[],
    plane: Plane,
    dt: number,
    wx: number,
    wz: number,
    cx: number,
    cz: number,
    cr: number,
    box: number,
    spdMin: number,
    spdMax: number,
    count: number,
    fade: number,
  ): void {
    const target = Math.round(count * fade);
    while (drops.length < target) drops.push({ x: 0, y: 0, z: 0, spd: 0 });
    const outR = (cr + 30) * (cr + 30);
    const maxR = Math.max(cr - 20, 0);
    let idx = 0;
    for (const d of drops) {
      if (idx >= target) {
        d.spd = 0;
        idx++;
        continue;
      }
      idx++;
      if (d.spd > 0) {
        d.x += wx * dt;
        d.z += wz * dt;
        d.y -= d.spd * dt;
      }
      const zx = d.x - cx,
        zz = d.z - cz;
      if (d.spd === 0 || zx * zx + zz * zz > outR || d.y < this.height(d.x, d.z)) {
        const a = this.rand() * Math.PI * 2,
          rr = Math.sqrt(this.rand()) * box;
        let px = plane.x + Math.cos(a) * rr,
          pz = plane.z + Math.sin(a) * rr;
        const dxc = px - cx,
          dzc = pz - cz;
        const dist = Math.hypot(dxc, dzc);
        if (dist > maxR) {
          px = cx + (dxc / dist) * maxR;
          pz = cz + (dzc / dist) * maxR;
        }
        d.x = px;
        d.z = pz;
        d.y = plane.y + 70 - this.rand() * 130;
        d.spd = spdMin + this.rand() * (spdMax - spdMin);
      }
    }
  }
}
