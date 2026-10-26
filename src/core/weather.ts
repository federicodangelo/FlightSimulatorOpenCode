import { coordKey } from './key.ts';
import { clamp, fbm3, hash } from './noise.ts';
import type { Cloud, CloudPuff, RainDrop, Vec2, WeatherCell } from './types.ts';

const FIELD_DRIFT = 0.3;
const MACRO_SCALE = 0.00012;
const MESO_SCALE = 0.0006;
const MICRO_SCALE = 0.0025;
const MACRO_T = 0.0004;
const MESO_T = 0.002;
const MICRO_T = 0.006;
const WIND_WANDER_AMP = 0.8;
const CELL_ADD_RANGE = 5;
const CELL_CULL_RANGE = 7;
const EVAL_SLOTS = 30;
const FADE_IN_S = 8;
const FADE_OUT_S = 6;
const CLOUD_ON = 0.35;
const CLOUD_OFF = 0.27;
const RAIN_ON = 0.55;
const RAIN_OFF = 0.47;
const STORM_ON = 0.62;
const STORM_OFF = 0.54;
const FOG_ON = 0.6;
const FOG_OFF = 0.52;
const RAIN_SPAWN_MIN = 0.5;
const STORM_SPAWN_MIN = 0.5;
const CLOUD_DECK_BASE_M = 800;
const CLOUD_DECK_SPAN_M = 600;
const RAIN_DECK_BASE_M = 1300;
const RAIN_DECK_SPAN_M = 400;
const STORM_DECK_BASE_M = 1700;
const STORM_DECK_SPAN_M = 400;
const FOG_DECK_BASE_M = 60;
const FOG_DECK_SPAN_M = 260;
const DECK_SPREAD_FRAC = 0.55;
const PUFF_SPREAD_FRAC = 0.9;
const PUFF_DY_SPAN = 80;
const PUFF_R_MIN = 120;
const PUFF_R_SPAN = 140;
const RAIN_COUNT_MAX = 200;
const STORM_COUNT_MAX = 220;
const RAIN_BOX_M = 340;
const RAIN_SPEED_MIN = 60;
const RAIN_SPEED_MAX = 92;
const STORM_SPEED_MIN = 88;
const STORM_SPEED_MAX = 128;
const DROP_EXIT_MARGIN_M = 30;
const DROP_CLAMP_MARGIN_M = 20;
const DROP_SPAWN_ABOVE_M = 70;
const DROP_SPAWN_SPAN_M = 130;
const HUMIDITY_BASE = 0.15;
const HUMIDITY_RANGE = 0.85;
const HUMIDITY_ALT_M = 1500;
const HUMIDITY_ALT_BONUS = 0.25;
const HUM_RAIN_WEIGHT = 0.85;
const HUM_CLOUD_WEIGHT = 0.4;
const WIND_SPEED_MIN = 2;
const WIND_SPEED_SPAN = 10;

// The only plane state weather.update() uses: XZ drives the sim, Y only
// rain/storm drop spawn height (drop payloads are excluded from hashState).
export interface WeatherPos {
  planeX: number;
  planeY: number;
  planeZ: number;
}

export interface WeatherMirror {
  fieldSeed: number;
  windDir: number;
  windBase: number;
  windSpd: number;
}

export class Weather {
  public static readonly CELL = 1024;
  private height: (x: number, z: number) => number;
  private rand: () => number;
  public rainDrops: RainDrop[] = [];
  public stormDrops: RainDrop[] = [];
  public cells: Map<number, WeatherCell> = new Map();
  public fieldEnabled = true;
  public fieldSeed: number;
  public windDir = 0;
  public windBase = 0;
  public windSpd = 0;
  public t = 0;
  public seedX = 0;
  public seedZ = 0;
  private evalTick = 0;

  constructor(height: (x: number, z: number) => number, rand: () => number = Math.random) {
    this.height = height;
    this.rand = rand;
    this.fieldSeed = (this.rand() * 0x7fffffff) | 0;
    this.windDir = this.rand() * Math.PI * 2;
    this.windBase = this.windDir;
    this.windSpd = WIND_SPEED_MIN + this.rand() * WIND_SPEED_SPAN;
  }

  public seed(x: number, z: number): void {
    this.seedX = x;
    this.seedZ = z;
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
    const c = this.cells.get(coordKey(gx, gz));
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
    let h =
      HUMIDITY_BASE +
      HUMIDITY_RANGE * Math.min(1, rainB * HUM_RAIN_WEIGHT + cloudB * HUM_CLOUD_WEIGHT);
    if (y > HUMIDITY_ALT_M) h += HUMIDITY_ALT_BONUS;
    return Math.min(1, Math.max(0, h));
  }

  /**
   * Key of the cell containing a world position. The packer is the same one the
   * chunk stores use: the old gx * 8192 + gz folded a column past 4096 cells
   * (about 4,000 km from the origin) back onto a nearer cell, so a long flight
   * would find the weather of somewhere else entirely.
   */
  public static cellKey(x: number, z: number): number {
    return coordKey(Math.floor(x / Weather.CELL), Math.floor(z / Weather.CELL));
  }

  private makeCell(gx: number, gz: number): WeatherCell {
    return {
      key: coordKey(gx, gz),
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
    const px = cell.cx - wx * this.t * FIELD_DRIFT;
    const pz = cell.cz - wz * this.t * FIELD_DRIFT;
    const macro = fbm3(px * MACRO_SCALE, pz * MACRO_SCALE, this.t * MACRO_T, 3, this.fieldSeed);
    const meso = fbm3(px * MESO_SCALE, pz * MESO_SCALE, this.t * MESO_T, 4, this.fieldSeed);
    const micro = fbm3(px * MICRO_SCALE, pz * MICRO_SCALE, this.t * MICRO_T, 3, this.fieldSeed);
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
    for (let dz = -CELL_ADD_RANGE; dz <= CELL_ADD_RANGE; dz++) {
      for (let dx = -CELL_ADD_RANGE; dx <= CELL_ADD_RANGE; dx++) {
        const gx = pcx + dx,
          gz = pcz + dz;
        const key = coordKey(gx, gz);
        if (this.cells.has(key)) continue;
        const cell = this.makeCell(gx, gz);
        this.cells.set(key, cell);
        if (this.fieldEnabled) this.evalCell(cell);
      }
    }
    const slot = ((this.evalTick % EVAL_SLOTS) + EVAL_SLOTS) % EVAL_SLOTS;
    for (const [key, cell] of this.cells) {
      const gx = Math.round(cell.cx / Weather.CELL);
      const gz = Math.round(cell.cz / Weather.CELL);
      // Recomputed every frame, never latched: a cell the plane flew past can
      // come back into range (the despawn ring is wider than the add ring, so
      // it is still resident), and a latched flag would keep it faded out and
      // deletable while the plane sits on top of it.
      cell.dying = Math.max(Math.abs(gx - pcx), Math.abs(gz - pcz)) > CELL_CULL_RANGE;
      if (((key % EVAL_SLOTS) + EVAL_SLOTS) % EVAL_SLOTS === slot) {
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
    if (cell.dying || cell.cloud < CLOUD_OFF)
      cell.cloudFade = Math.max(0, cell.cloudFade - dt / FADE_OUT_S);
    else if (cell.cloud > CLOUD_ON) cell.cloudFade = Math.min(1, cell.cloudFade + dt / FADE_IN_S);
    if (cell.cloudFade > 0) {
      if (!cell.cloudDeck) {
        const target = Math.max(1, Math.round(cell.cloud * 6));
        const puffs: CloudPuff[] = [];
        for (let j = 0; j < target; j++) puffs.push(this.makePuff());
        cell.cloudDeck = {
          x: cell.cx,
          y: CLOUD_DECK_BASE_M + CLOUD_DECK_SPAN_M * cell.cloud,
          z: cell.cz,
          puffs,
        };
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

    if (cell.dying || cell.rain < RAIN_OFF)
      cell.rainFade = Math.max(0, cell.rainFade - dt / FADE_OUT_S);
    else if (cell.rain > RAIN_ON) cell.rainFade = Math.min(1, cell.rainFade + dt / FADE_IN_S);
    if (cell.rainFade > 0 && !cell.rainDeck) {
      const [jx, jz] = this.cellJitter(cell);
      cell.rainDeck = this.makeDeck(
        cell.cx + jx,
        cell.cz + jz,
        RAIN_DECK_BASE_M + RAIN_DECK_SPAN_M * cell.rain,
        6 + Math.round(cell.rain * 3),
        220 + 180 * cell.rain,
        Weather.CELL * DECK_SPREAD_FRAC,
      );
    } else if (cell.rainFade <= 0 && cell.rainDeck) {
      cell.rainDeck = null;
    }

    if (cell.dying || cell.storm < STORM_OFF)
      cell.stormFade = Math.max(0, cell.stormFade - dt / FADE_OUT_S);
    else if (cell.storm > STORM_ON) cell.stormFade = Math.min(1, cell.stormFade + dt / FADE_IN_S);
    if (cell.stormFade > 0 && !cell.stormDeck) {
      const [jx, jz] = this.cellJitter(cell);
      cell.stormDeck = this.makeDeck(
        cell.cx + jx,
        cell.cz + jz,
        STORM_DECK_BASE_M + STORM_DECK_SPAN_M * cell.storm,
        8 + Math.round(cell.storm * 4),
        300 + 250 * cell.storm,
        Weather.CELL * DECK_SPREAD_FRAC,
      );
    } else if (cell.stormFade <= 0 && cell.stormDeck) {
      cell.stormDeck = null;
    }

    if (cell.dying || cell.fog < FOG_OFF || cell.stormFade > 0)
      cell.fogFade = Math.max(0, cell.fogFade - dt / FADE_OUT_S);
    else if (cell.fog > FOG_ON) cell.fogFade = Math.min(1, cell.fogFade + dt / FADE_IN_S);
    if (cell.fogFade > 0 && !cell.fogDeck) {
      const [jx, jz] = this.cellJitter(cell);
      const x = cell.cx + jx,
        z = cell.cz + jz;
      cell.fogDeck = this.makeDeck(
        x,
        z,
        Math.max(this.height(x, z), 0) + FOG_DECK_BASE_M + cell.phase * FOG_DECK_SPAN_M,
        3 + Math.round(cell.fog * 3),
        220 + 180 * cell.fog,
        Weather.CELL * DECK_SPREAD_FRAC,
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
      dx: (this.rand() - 0.5) * Weather.CELL * PUFF_SPREAD_FRAC,
      dy: (this.rand() - 0.5) * PUFF_DY_SPAN,
      dz: (this.rand() - 0.5) * Weather.CELL * PUFF_SPREAD_FRAC,
      r: PUFF_R_MIN + this.rand() * PUFF_R_SPAN,
    };
  }

  public update(dt: number, pos: WeatherPos): void {
    this.t += dt;
    if (this.fieldEnabled) {
      const bwx = Math.sin(this.windBase) * this.windSpd;
      const bwz = Math.cos(this.windBase) * this.windSpd;
      const px = pos.planeX - bwx * this.t * FIELD_DRIFT;
      const pz = pos.planeZ - bwz * this.t * FIELD_DRIFT;
      const macro = fbm3(px * MACRO_SCALE, pz * MACRO_SCALE, this.t * MACRO_T, 3, this.fieldSeed);
      this.windDir = this.windBase + (macro - 0.5) * WIND_WANDER_AMP;
    }
    this.updateCells(pos.planeX, pos.planeZ, dt);
    const [wx, wz] = this.windVec();
    const rv = this.fieldAt(pos.planeX, pos.planeZ, 'rain');
    const rainTarget = rv > RAIN_SPAWN_MIN ? Math.round(RAIN_COUNT_MAX * rv) : 0;
    this.maintainDrops(
      this.rainDrops,
      pos,
      dt,
      wx,
      wz,
      pos.planeX,
      pos.planeZ,
      RAIN_BOX_M,
      RAIN_BOX_M,
      RAIN_SPEED_MIN,
      RAIN_SPEED_MAX,
      rainTarget,
      1,
    );
    const sv = this.fieldAt(pos.planeX, pos.planeZ, 'storm');
    const stormTarget = sv > STORM_SPAWN_MIN ? Math.round(STORM_COUNT_MAX * sv) : 0;
    this.maintainDrops(
      this.stormDrops,
      pos,
      dt,
      wx,
      wz,
      pos.planeX,
      pos.planeZ,
      RAIN_BOX_M,
      RAIN_BOX_M,
      STORM_SPEED_MIN,
      STORM_SPEED_MAX,
      stormTarget,
      1,
    );
  }

  private maintainDrops(
    drops: RainDrop[],
    pos: WeatherPos,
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
    const outR = (cr + DROP_EXIT_MARGIN_M) * (cr + DROP_EXIT_MARGIN_M);
    const maxR = Math.max(cr - DROP_CLAMP_MARGIN_M, 0);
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
        let px = cx + Math.cos(a) * rr,
          pz = cz + Math.sin(a) * rr;
        const dxc = px - cx,
          dzc = pz - cz;
        const dist = Math.hypot(dxc, dzc);
        if (dist > maxR) {
          px = cx + (dxc / dist) * maxR;
          pz = cz + (dzc / dist) * maxR;
        }
        d.x = px;
        d.z = pz;
        d.y = pos.planeY + DROP_SPAWN_ABOVE_M - this.rand() * DROP_SPAWN_SPAN_M;
        d.spd = spdMin + this.rand() * (spdMax - spdMin);
      }
    }
  }

  // Lockstep replica glue: main snapshots the constructor-derived wind/seed
  // fields (taken right after construction, before any update), workers apply
  // them to a fresh Weather and replay every seed()/update() call.
  public mirrorState(): WeatherMirror {
    return {
      fieldSeed: this.fieldSeed,
      windDir: this.windDir,
      windBase: this.windBase,
      windSpd: this.windSpd,
    };
  }

  public applyMirrorState(s: WeatherMirror): void {
    this.fieldSeed = s.fieldSeed;
    this.windDir = s.windDir;
    this.windBase = s.windBase;
    this.windSpd = s.windSpd;
  }

  // 32-bit FNV-1a over bit-exact float64 mixes, covering all lockstep-driven
  // sim state. Excludes rand-only payloads (drop positions, puff details) so
  // replicas with different rand streams still hash equal; deck presence flags
  // are fade-driven and therefore deterministic.
  public hashState(): number {
    const dv = new DataView(new ArrayBuffer(8));
    let h = 2166136261;
    const mix = (n: number): void => {
      h = Math.imul(h ^ (n >>> 0), 16777619);
    };
    const put = (v: number): void => {
      dv.setFloat64(0, v);
      mix(dv.getUint32(0));
      mix(dv.getUint32(4));
    };
    put(this.t);
    put(this.evalTick);
    put(this.fieldSeed);
    put(this.seedX);
    put(this.seedZ);
    put(this.windDir);
    put(this.windBase);
    put(this.windSpd);
    mix(this.fieldEnabled ? 1 : 0);
    for (const c of this.cells.values()) {
      put(c.key);
      put(c.cx);
      put(c.cz);
      put(c.phase);
      put(c.cloud);
      put(c.rain);
      put(c.storm);
      put(c.fog);
      put(c.turb);
      put(c.cloudFade);
      put(c.rainFade);
      put(c.stormFade);
      put(c.fogFade);
      mix(
        (c.dying ? 1 : 0) |
          (c.cloudDeck ? 2 : 0) |
          (c.rainDeck ? 4 : 0) |
          (c.stormDeck ? 8 : 0) |
          (c.fogDeck ? 16 : 0),
      );
    }
    return h >>> 0;
  }
}
