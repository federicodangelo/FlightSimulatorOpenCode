import { clamp, fbm3, hash } from './noise.ts';
import type { Plane } from './plane.ts';
import type {
  Cloud,
  CloudPuff,
  Flock,
  FogBank,
  RainDrop,
  Storm,
  Vec2,
  WeatherCell,
} from './types.ts';

export class Weather {
  static CELL = 1024;
  height: (x: number, z: number) => number;
  rand: () => number;
  clouds: Cloud[] = [];
  shadowCircles: Float32Array = new Float32Array(0);
  shadowCells: Map<number, number[]> = new Map();
  flocks: Flock[] = [];
  rainDrops: RainDrop[] = [];
  fogs: FogBank[] = [];
  storms: Storm[] = [];
  cells: Map<number, WeatherCell> = new Map();
  fieldEnabled = true;
  fieldSeed: number;
  windDir = 0;
  windBase = 0;
  windSpd = 0;
  t = 0;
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
    this.buildShadows();
  }

  seed(x: number, z: number): void {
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
    return { x, y, z, puffs, fade: 1 };
  }

  windVec(): Vec2 {
    return [Math.sin(this.windDir) * this.windSpd, Math.cos(this.windDir) * this.windSpd];
  }

  stormAt(x: number, z: number): Storm | null {
    let best: Storm | null = null;
    let bd = Infinity;
    for (const s of this.storms) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < s.r && d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  private cellScalar(
    gx: number,
    gz: number,
    sel: 'cloud' | 'rain' | 'storm' | 'fog' | 'turb',
  ): number {
    const c = this.cells.get(gx * 8192 + gz);
    if (c) return c[sel];
    const tmp = this.makeCell(gx, gz);
    this.evalCell(tmp);
    return tmp[sel];
  }

  fieldAt(x: number, z: number, sel: 'cloud' | 'rain' | 'storm' | 'fog' | 'turb'): number {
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

  turbAt(x: number, z: number): number {
    return this.fieldAt(x, z, 'turb');
  }

  humidity(x: number, z: number, y: number): number {
    const rainB = this.fieldAt(x, z, 'rain');
    const cloudB = this.fieldAt(x, z, 'cloud');
    let h = 0.15 + 0.85 * Math.min(1, rainB * 0.85 + cloudB * 0.4);
    if (y > 1500) h += 0.25;
    return Math.min(1, Math.max(0, h));
  }

  static cellKey(x: number, z: number): number {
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
      feature: null,
      cloudObj: null,
      fade: 0,
      rainFade: 0,
      deck: null,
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
        this.trySpawn(cell);
      }
    }
    const [wx, wz] = this.windVec();
    const slot = ((this.evalTick % 30) + 30) % 30;
    for (const [key, cell] of this.cells) {
      const gx = Math.round(cell.cx / Weather.CELL);
      const gz = Math.round(cell.cz / Weather.CELL);
      if (Math.max(Math.abs(gx - pcx), Math.abs(gz - pcz)) > 7) cell.dying = true;
      if (((key % 30) + 30) % 30 === slot) {
        if (this.fieldEnabled) this.evalCell(cell);
        this.trySpawn(cell);
        this.checkDespawn(cell);
      }
      this.stepCell(cell, dt, wx, wz);
    }
  }

  private trySpawn(cell: WeatherCell): void {
    if (cell.dying) return;
    const gx = Math.round(cell.cx / Weather.CELL);
    const gz = Math.round(cell.cz / Weather.CELL);
    if (!cell.feature) {
      const jx = (hash(gx * 7 + 11, gz * 13 + 3, this.fieldSeed) - 0.5) * Weather.CELL * 0.6;
      const jz = (hash(gx * 13 + 5, gz * 7 + 17, this.fieldSeed) - 0.5) * Weather.CELL * 0.6;
      const x = cell.cx + jx,
        z = cell.cz + jz;
      if (cell.storm > 0.62) {
        const r = 2200 + 2000 * cell.storm;
        const core = r * (0.3 + 0.2 * cell.turb);
        const deck = this.makeDeck(
          x,
          z,
          1700 + 400 * cell.storm,
          8 + Math.round(cell.storm * 4),
          300 + 250 * cell.storm,
          core * 0.75,
        );
        const s: Storm = { x, z, r, core, drops: [], deck, fade: 0 };
        this.storms.push(s);
        cell.feature = s;
        cell.fade = 0;
      } else if (cell.fog > 0.6) {
        const r = 400 + 500 * cell.fog;
        const y = Math.max(this.height(x, z), 0) + 60 + cell.phase * 260;
        const fb: FogBank = { x, y, z, r, fade: 0 };
        this.fogs.push(fb);
        cell.feature = fb;
        cell.fade = 0;
      }
    }
    if (cell.cloud > 0.35) {
      const target = Math.max(1, Math.round(cell.cloud * 6));
      if (!cell.cloudObj) {
        const puffs: CloudPuff[] = [];
        for (let j = 0; j < target; j++) puffs.push(this.makePuff());
        const c: Cloud = { x: cell.cx, y: 800 + 600 * cell.cloud, z: cell.cz, puffs, fade: 0 };
        this.clouds.push(c);
        cell.cloudObj = c;
      } else {
        const c = cell.cloudObj;
        while (c.puffs.length < target) c.puffs.push(this.makePuff());
        while (c.puffs.length > target + 2) c.puffs.pop();
      }
    }
  }

  private makePuff(): CloudPuff {
    return {
      dx: (this.rand() - 0.5) * Weather.CELL * 0.9,
      dy: (this.rand() - 0.5) * 80,
      dz: (this.rand() - 0.5) * Weather.CELL * 0.9,
      r: 120 + this.rand() * 140,
    };
  }

  private checkDespawn(cell: WeatherCell): void {
    const f = cell.feature;
    if (cell.dying || !f) return;
    if ('core' in f) {
      if (cell.storm < 0.54) cell.dying = true;
    } else if (cell.fog < 0.52) cell.dying = true;
  }

  private stepCell(cell: WeatherCell, dt: number, wx: number, wz: number): void {
    const f = cell.feature;
    if (f) {
      if (cell.dying) cell.fade = Math.max(0, cell.fade - dt / 6);
      else cell.fade = Math.min(1, cell.fade + dt / 8);
      f.fade = cell.fade;
    }
    const c = cell.cloudObj;
    if (c) {
      if (cell.dying || cell.cloud < 0.27) c.fade = Math.max(0, c.fade - dt / 6);
      else c.fade = Math.min(1, c.fade + dt / 8);
      for (const p of c.puffs) {
        p.dx += wx * dt;
        p.dz += wz * dt;
        if (p.dx > Weather.CELL / 2) p.dx -= Weather.CELL;
        else if (p.dx < -Weather.CELL / 2) p.dx += Weather.CELL;
        if (p.dz > Weather.CELL / 2) p.dz -= Weather.CELL;
        else if (p.dz < -Weather.CELL / 2) p.dz += Weather.CELL;
      }
      if (c.fade <= 0 && (cell.dying || cell.cloud <= 0.35)) {
        const ci = this.clouds.indexOf(c);
        if (ci >= 0) this.clouds.splice(ci, 1);
        cell.cloudObj = null;
      }
    }
    if (cell.dying || cell.rain < 0.47) cell.rainFade = Math.max(0, cell.rainFade - dt / 6);
    else if (cell.rain > 0.55) cell.rainFade = Math.min(1, cell.rainFade + dt / 8);
    if (cell.rainFade > 0 && !cell.deck) {
      const gx = Math.round(cell.cx / Weather.CELL);
      const gz = Math.round(cell.cz / Weather.CELL);
      const jx = (hash(gx * 7 + 11, gz * 13 + 3, this.fieldSeed) - 0.5) * Weather.CELL * 0.6;
      const jz = (hash(gx * 13 + 5, gz * 7 + 17, this.fieldSeed) - 0.5) * Weather.CELL * 0.6;
      cell.deck = this.makeDeck(
        cell.cx + jx,
        cell.cz + jz,
        1300 + 400 * cell.rain,
        6 + Math.round(cell.rain * 3),
        220 + 180 * cell.rain,
        Weather.CELL * 0.55,
      );
    } else if (cell.rainFade <= 0 && cell.deck) {
      cell.deck = null;
    }
    if (cell.dying) {
      if (f && cell.fade <= 0) this.removeFeature(cell);
      if (!cell.feature && !cell.cloudObj && cell.rainFade <= 0 && !cell.deck)
        this.cells.delete(cell.key);
    }
  }

  private removeFeature(cell: WeatherCell): void {
    const f = cell.feature;
    if (!f) return;
    if ('core' in f) {
      const i = this.storms.indexOf(f);
      if (i >= 0) this.storms.splice(i, 1);
    } else {
      const i = this.fogs.indexOf(f);
      if (i >= 0) this.fogs.splice(i, 1);
    }
    cell.feature = null;
  }

  private buildShadows(): void {
    const circ: number[] = [];
    for (const c of this.clouds)
      for (const p of c.puffs) circ.push(c.x + p.dx, c.z + p.dz, p.r * 0.9);
    for (const c of this.cells.values())
      if (c.deck)
        for (const p of c.deck.puffs) circ.push(c.deck.x + p.dx, c.deck.z + p.dz, p.r * 0.9);
    for (const s of this.storms)
      for (const p of s.deck.puffs) circ.push(s.deck.x + p.dx, s.deck.z + p.dz, p.r * 0.9);
    this.shadowCircles = new Float32Array(circ);
    this.shadowCells = new Map();
    for (let i = 0; i < circ.length; i += 3) {
      const key = Math.floor(circ[i] / 512) * 8192 + Math.floor(circ[i + 1] / 512);
      let list = this.shadowCells.get(key);
      if (!list) {
        list = [];
        this.shadowCells.set(key, list);
      }
      list.push(i / 3);
    }
  }

  update(dt: number, plane: Plane): void {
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
    this.buildShadows();
    const iv = this.fieldAt(plane.x, plane.z, 'rain');
    const rainTarget = iv > 0.5 ? Math.round(200 * iv) : 0;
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
    for (const st of this.storms) {
      const rr = st.core;
      const dx = plane.x - st.x,
        dz = plane.z - st.z;
      const near = rr + 500;
      if (dx * dx + dz * dz > near * near) continue;
      this.maintainDrops(st.drops, plane, dt, wx, wz, st.x, st.z, rr, 300, 88, 128, 220, st.fade);
    }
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
