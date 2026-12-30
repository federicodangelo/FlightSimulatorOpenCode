import { rwyFrame } from './airport.ts';
import { demoInput } from './autopilot.ts';
import { Fuel } from './fuel.ts';
import { FlightFx } from './fx.ts';
import { GroundHandling, RIDE_H } from './ground.ts';
import { detectTouchdown, gradeLanding, type LandingResult, PatternTracker } from './landing.ts';
import { type NavReadout, navReadout, nearestAirport } from './nav.ts';
import { fbm } from './noise.ts';
import { Plane } from './plane.ts';
import { Scoring } from './scoring.ts';
import type { TerrainField } from './terrain.ts';
import type { InputState, Mode, Vec2 } from './types.ts';
import { World } from './world.ts';

export type SimEvent =
  | { type: 'ring'; pts: number }
  | { type: 'checkpoint'; pts: number }
  | { type: 'pattern'; pts: number }
  | { type: 'touchdown'; result: LandingResult }
  | { type: 'bounce' }
  | { type: 'liftoff' }
  | { type: 'crash'; x: number; y: number; z: number; water: boolean }
  | { type: 'finish' }
  | { type: 'stallBeep' }
  | { type: 'vapor'; x: number; y: number; z: number }
  | { type: 'smoke'; x: number; y: number; z: number; vx: number; vy: number; vz: number };

const XC_CLOCK0_S = 300;
const RING_CLOCK0_S = 60 * 10;
const RING_DL0_S = 45;
const CP_RADIUS_M = 400;
const CP_PTS = 500;
const CP_TIME_BONUS_S = 30;
const SPAWN_INSET_M = 30;
const HELP_TIME_S = 8;
const LAND_DISPLAY_S = 6;
const SMOKE_INTERVAL_S = 0.3;
const SMOKE_RANGE_M = 2200;
const CHIMNEY_ALONG_M = -70;
const CHIMNEY_LAT_M = 62;
const CHIMNEY_TOP_M = 18;
const SMOKE_RISE_VY = 2.2;
const VSI_FPM = 196.85;
const VSI_SMOOTH_RATE = 3;
const VAPOR_TIP_OUT_M = 7.2;
const VAPOR_TIP_UP_M = 0.75;
const VAPOR_TIP_FWD_M = 0.9;
const VAPOR_TAIL_BACK_M = 6.4;
const VAPOR_TAIL_UP_M = -0.3;
const STALL_BEEP_INTERVAL_S = 0.45;
const STORM_ACTIVE = 0.5;
const STORM_HEAVY = 0.75;
const GUST_HEAVY_K = 2.4;
const GUST_MILD_K = 0.9;
const GUST_SCALE = 1.5;
const GUST_MIN_V = 0.2;
const GUST_VERT_FREQ = 0.55;
const GUST_LAT_FREQ = 0.45;
const GUST_STORM_TIME_SCALE = 2.3;
const GUST_STORM_SEED = 700;
const GUST_VERT_M = 5;
const GUST_LAT_M = 2.5;
const ROLL_DECEL0 = 0.6;
const ROLL_DECEL_V = 0.015;
const ROLL_LAT_DAMP = 8;
const PATTERN_RADIUS_M = 3000;
const MENU_GROUND_CLEAR_M = 3;
const DEMO_MAX_S = 40;

export class Simulation {
  public terrain: TerrainField;
  public plane: Plane;
  public world: World;
  public scoring = new Scoring(0);
  public fuel = new Fuel();
  public ground = new GroundHandling();
  private fx = new FlightFx();
  public pattern = new PatternTracker();
  public mode: Mode = 'free';
  public clock = 0;
  public ringDl: number[] = [];
  public xcLeg = 0;
  public crashed = false;
  public over = false;
  public landed = false;
  public lastLanding: LandingResult | null = null;
  public landTimer = 0;
  public landings = 0;
  public helpTimer = HELP_TIME_S;
  private stallTimer = 0;
  private smokeTimer = 0;
  private prevY: number | null = null;
  public vsi = 0;
  public nav: NavReadout | null = null;
  public directTo: number | null = null;
  // Where the direct-to leg was engaged: the CDI measures cross-track error
  // from here to the selected airport, not the angle off an arbitrary course.
  public directFrom: Vec2 | null = null;
  private time = 0;
  public fuelOn = true;
  public turbulence = false;
  private pendingGear: number | null = null;
  private pendingFlap: number | null = null;
  private pendingTrimReset = false;
  private queue: SimEvent[] = [];

  constructor(terrain: TerrainField) {
    this.terrain = terrain;
    this.plane = new Plane((x, z) => terrain.height(x, z));
    this.world = new World(this.plane, terrain);
  }

  private emit(ev: SimEvent): void {
    this.queue.push(ev);
  }

  public drainEvents(): SimEvent[] {
    const out = this.queue;
    this.queue = [];
    return out;
  }

  public setGear(v: number): void {
    this.pendingGear = v;
  }

  public cycleFlaps(): void {
    this.pendingFlap = (this.plane.flapDetent + 1) % 3;
  }

  public resetTrim(): void {
    this.pendingTrimReset = true;
  }

  public cycleDirectTo(dir = 1): void {
    const n = this.terrain.airports.length;
    if (n === 0) {
      this.directTo = null;
      this.directFrom = null;
      return;
    }
    if (this.directTo == null) {
      this.directTo = dir > 0 ? 0 : n - 1;
    } else {
      const next = this.directTo + (dir > 0 ? 1 : -1);
      this.directTo = next < 0 || next >= n ? null : next;
    }
    this.directFrom = this.directTo == null ? null : [this.plane.x, this.plane.z];
  }

  public spawnPlane(): void {
    const aps = this.terrain.airports;
    this.ground.reset();
    this.landed = false;
    if (aps.length === 0) {
      this.plane.reset();
      return;
    }
    const a = aps[0];
    const al = -a.len / 2 + SPAWN_INSET_M;
    this.plane.place(
      a.x + Math.sin(a.hdg) * al,
      a.padH + RIDE_H,
      a.z + Math.cos(a.hdg) * al,
      a.hdg,
      0,
      0,
    );
    this.landed = true;
    this.ground.phase = 'onGround';
  }

  // Weather lockstep hook: fired right after every world.update() with the
  // exact (dt, plane.x, plane.z) the weather saw, before anything else can
  // move the plane (menu respawn reset, fixed-timestep multi-steps).
  public onWeatherFrame?: (dt: number, x: number, y: number, z: number) => void;

  // Every entry point (new run, demo fly-by, return to menu) installs a fresh
  // world, so everything a run mutates must be back at its initial value here.
  // start/startDemo/toMenu each carried their own list, and the demo and menu
  // lists had drifted to a handful of fields: a crashed or landed run left its
  // crash flag, fuel state, landing counts, timers and nav target behind for the
  // attract loop to read.
  private resetRunState(): void {
    this.time = 0;
    this.scoring.reset();
    this.crashed = false;
    this.over = false;
    this.landed = false;
    this.ground.reset();
    this.pattern.reset();
    this.xcLeg = 0;
    this.clock = 0;
    this.ringDl = [];
    this.lastLanding = null;
    this.landTimer = 0;
    this.landings = 0;
    this.directTo = null;
    this.directFrom = null;
    this.nav = null;
    this.smokeTimer = 0;
    this.fuel = new Fuel();
    this.prevY = null;
    this.vsi = 0;
    this.helpTimer = HELP_TIME_S;
    this.stallTimer = 0;
    this.queue = [];
  }

  public start(mode: Mode, rand?: () => number): void {
    this.mode = mode;
    this.terrain.reseed(rand);
    this.resetRunState();
    this.spawnPlane();
    this.world = new World(this.plane, this.terrain, rand, mode === 'rings');
    this.xcLeg = mode === 'xc' && this.terrain.airports.length > 1 ? 1 : 0;
    this.clock = mode === 'rings' ? RING_CLOCK0_S : mode === 'xc' ? XC_CLOCK0_S : 0;
    this.ringDl = mode === 'rings' ? this.world.rings.map(() => RING_DL0_S) : [];
  }

  public startDemo(): void {
    this.terrain.reseed();
    this.resetRunState();
    this.plane.reset();
    this.world = new World(this.plane, this.terrain);
  }

  public toMenu(): void {
    this.terrain.reseed();
    this.resetRunState();
    this.plane.reset();
    this.world = new World(this.plane, this.terrain);
  }

  private crash(): void {
    const water = this.terrain.height(this.plane.x, this.plane.z) < 0;
    this.emit({ type: 'crash', x: this.plane.x, y: this.plane.y, z: this.plane.z, water });
    this.ground.phase = 'crashed';
    this.crashed = true;
  }

  private finish(): void {
    this.over = true;
    this.emit({ type: 'finish' });
  }

  public step(dt: number, input: InputState): void {
    this.time += dt;
    if (this.pendingGear != null) {
      input.gearSet = this.pendingGear;
      this.pendingGear = null;
    }
    if (this.pendingFlap != null) {
      input.flapSet = this.pendingFlap;
      this.pendingFlap = null;
    }
    if (this.pendingTrimReset) {
      input.trimReset = true;
      this.pendingTrimReset = false;
    }
    if (this.fuelOn && this.fuel.empty()) input.throttleHold = 0;
    const w = this.world.weather;
    const sv = this.landed || !w.fieldEnabled ? 0 : w.fieldAt(this.plane.x, this.plane.z, 'storm');
    let gustX = 0;
    let gustY = 0;
    let gustZ = 0;
    if (sv > STORM_ACTIVE) {
      const k = (sv > STORM_HEAVY ? GUST_HEAVY_K : GUST_MILD_K) * sv;
      const st = this.time * GUST_STORM_TIME_SCALE + GUST_STORM_SEED;
      gustY = (fbm(st * GUST_VERT_FREQ + 40, 12.3) - 0.5) * 2 * GUST_VERT_M * k;
      gustX = (fbm(st * GUST_LAT_FREQ + 90, 55.1) - 0.5) * 2 * GUST_LAT_M * k;
      gustZ = (fbm(st * GUST_LAT_FREQ + 130, 77.9) - 0.5) * 2 * GUST_LAT_M * k;
    } else if (this.turbulence && !this.landed && w.fieldEnabled) {
      const tv = w.turbAt(this.plane.x, this.plane.z);
      if (tv > GUST_MIN_V) {
        const k = tv * GUST_SCALE;
        gustY = (fbm(this.time * GUST_VERT_FREQ + 40, 12.3) - 0.5) * 2 * GUST_VERT_M * k;
        gustX = (fbm(this.time * GUST_LAT_FREQ + 90, 55.1) - 0.5) * 2 * GUST_LAT_M * k;
        gustZ = (fbm(this.time * GUST_LAT_FREQ + 130, 77.9) - 0.5) * 2 * GUST_LAT_M * k;
      }
    }
    const wv = this.world.weather.windVec();
    this.plane.wind = [wv[0] + gustX, gustY, wv[1] + gustZ];
    this.plane.update(dt, input);
    if (this.fuelOn) {
      this.fuel.update(dt, this.plane.throttle);
      if (this.landed) this.fuel.refuel(dt);
    }
    this.plane.fuelFrac = this.fuelOn ? this.fuel.percent() : 1;
    const pts = this.world.update(dt, this.plane);
    this.onWeatherFrame?.(dt, this.plane.x, this.plane.y, this.plane.z);
    if (pts && this.mode === 'rings') {
      this.scoring.addRing(pts);
      this.emit({ type: 'ring', pts });
    }
    if (this.mode === 'rings') {
      for (let i = 0; i < this.ringDl.length; i++) {
        this.ringDl[i] -= dt;
        if (this.ringDl[i] <= 0) {
          const r = this.world.rings[i];
          if (r) this.world.spawner.spawn(r, this.plane);
          this.ringDl[i] = RING_DL0_S;
        }
      }
      this.clock -= dt;
      if (this.clock <= 0) {
        this.clock = 0;
        this.finish();
      }
    }
    if (this.mode === 'xc') {
      this.clock -= dt;
      if (this.clock <= 0) {
        this.clock = 0;
        this.finish();
      } else {
        const aps = this.terrain.airports;
        if (aps.length > 0) {
          const cp = aps[this.xcLeg % aps.length];
          if (Math.hypot(cp.x - this.plane.x, cp.z - this.plane.z) < CP_RADIUS_M) {
            this.scoring.addBonus(CP_PTS);
            this.clock += CP_TIME_BONUS_S;
            this.xcLeg++;
            this.emit({ type: 'checkpoint', pts: CP_PTS });
          }
        }
      }
    }
    this.scoring.update(dt);
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = SMOKE_INTERVAL_S;
      for (const a of this.terrain.airports) {
        if (Math.hypot(a.x - this.plane.x, a.z - this.plane.z) > SMOKE_RANGE_M) continue;
        const f = rwyFrame(a);
        const al = CHIMNEY_ALONG_M;
        const la = a.wid / 2 + CHIMNEY_LAT_M;
        this.emit({
          type: 'smoke',
          x: a.x + f.ax * al + f.px * la,
          y: a.padH + CHIMNEY_TOP_M,
          z: a.z + f.az * al + f.pz * la,
          vx: wv[0],
          vy: SMOKE_RISE_VY,
          vz: wv[1],
        });
      }
    }
    if (this.prevY != null && dt > 0) {
      const inst = this.landed ? 0 : ((this.plane.y - this.prevY) / dt) * VSI_FPM;
      this.vsi += (inst - this.vsi) * Math.min(1, VSI_SMOOTH_RATE * dt);
    }
    this.prevY = this.plane.y;
    const hum = this.world.weather.humidity(this.plane.x, this.plane.z, this.plane.y);
    const fxr = this.fx.update(dt, this.plane, hum);
    if (fxr.wings) {
      const p = this.plane;
      for (const s of [1, -1]) {
        this.emit({
          type: 'vapor',
          x:
            p.x + p.R[0] * s * VAPOR_TIP_OUT_M + p.U[0] * VAPOR_TIP_UP_M + p.F[0] * VAPOR_TIP_FWD_M,
          y:
            p.y + p.R[1] * s * VAPOR_TIP_OUT_M + p.U[1] * VAPOR_TIP_UP_M + p.F[1] * VAPOR_TIP_FWD_M,
          z:
            p.z + p.R[2] * s * VAPOR_TIP_OUT_M + p.U[2] * VAPOR_TIP_UP_M + p.F[2] * VAPOR_TIP_FWD_M,
        });
      }
    }
    if (fxr.tail) {
      const p = this.plane;
      this.emit({
        type: 'vapor',
        x: p.x - p.F[0] * VAPOR_TAIL_BACK_M + p.U[0] * VAPOR_TAIL_UP_M,
        y: p.y - p.F[1] * VAPOR_TAIL_BACK_M + p.U[1] * VAPOR_TAIL_UP_M,
        z: p.z - p.F[2] * VAPOR_TAIL_BACK_M + p.U[2] * VAPOR_TAIL_UP_M,
      });
    }
    if (this.plane.isStalled() && !this.landed) {
      this.stallTimer -= dt;
      if (this.stallTimer <= 0) {
        this.emit({ type: 'stallBeep' });
        this.stallTimer = STALL_BEEP_INTERVAL_S;
      }
    } else {
      this.stallTimer = 0;
    }
    const ev = this.ground.update(this.plane, dt, this.terrain.airports);
    this.landed = this.ground.phase === 'onGround';
    if (this.landed) {
      const fx = this.plane.F[0];
      const fz = this.plane.F[2];
      const flen = Math.hypot(fx, fz) || 1;
      const ux = fx / flen;
      const uz = fz / flen;
      const fwd = this.plane.vx * ux + this.plane.vz * uz;
      const lat = this.plane.vx * -uz + this.plane.vz * ux;
      const gs = Math.hypot(this.plane.vx, this.plane.vz);
      const dec = Math.min(Math.abs(fwd), (ROLL_DECEL0 + gs * ROLL_DECEL_V) * dt);
      const newFwd = fwd - Math.sign(fwd) * dec;
      const newLat = lat * Math.max(0, 1 - ROLL_LAT_DAMP * dt);
      this.plane.vx = ux * newFwd - uz * newLat;
      this.plane.vz = uz * newFwd + ux * newLat;
    }
    if (ev) {
      if (ev.type === 'crash') {
        this.crash();
      } else if (ev.type === 'touchdown' && ev.arrived) {
        const td = detectTouchdown(this.plane, this.terrain.airports);
        const res = td ? gradeLanding(td) : null;
        if (res) {
          this.lastLanding = res;
          this.landTimer = LAND_DISPLAY_S;
          this.landings++;
          this.scoring.addBonus(res.pts);
          this.pattern.reset();
          this.emit({ type: 'touchdown', result: res });
        }
      } else if (ev.type === 'bounce') {
        this.emit({ type: 'bounce' });
      } else if (ev.type === 'liftoff') {
        this.emit({ type: 'liftoff' });
      }
    }
    if (!this.crashed) {
      const na = nearestAirport(this.terrain.airports, this.plane.x, this.plane.z);
      if (na && Math.hypot(na.x - this.plane.x, na.z - this.plane.z) < PATTERN_RADIUS_M) {
        const pp = this.pattern.update(na, this.plane.x, this.plane.z, this.plane.yaw);
        if (pp) {
          this.scoring.addBonus(pp);
          this.emit({ type: 'pattern', pts: pp });
        }
      } else this.pattern.reset();
    }
    const aps = this.terrain.airports;
    if (this.mode === 'xc' && aps.length > 0) {
      const tgt = aps[this.xcLeg % aps.length];
      const prev = aps[(this.xcLeg - 1 + aps.length) % aps.length];
      this.nav = navReadout(
        tgt,
        this.plane.x,
        this.plane.y,
        this.plane.z,
        Math.atan2(tgt.x - this.plane.x, tgt.z - this.plane.z),
        [prev.x, prev.z],
      );
    } else if (this.directTo != null) {
      const tgt = aps[this.directTo] ?? null;
      this.nav = tgt
        ? navReadout(
            tgt,
            this.plane.x,
            this.plane.y,
            this.plane.z,
            Math.atan2(tgt.x - this.plane.x, tgt.z - this.plane.z),
            this.directFrom,
          )
        : null;
    } else if (this.mode === 'landing') {
      const tgt = nearestAirport(aps, this.plane.x, this.plane.z);
      this.nav = tgt ? navReadout(tgt, this.plane.x, this.plane.y, this.plane.z, tgt.hdg) : null;
    } else this.nav = null;
    if (this.landTimer > 0) this.landTimer -= dt;
    if (this.helpTimer > 0) this.helpTimer -= dt;
  }

  public menuStep(dt: number): void {
    this.time += dt;
    this.plane.update(dt, demoInput(this.plane, this.world.rings));
    this.world.update(dt, this.plane);
    this.onWeatherFrame?.(dt, this.plane.x, this.plane.y, this.plane.z);
    if (this.plane.y < this.plane.groundHeight() + MENU_GROUND_CLEAR_M) this.plane.reset();
  }

  public demoStep(dt: number): boolean {
    this.time += dt;
    this.plane.update(dt, demoInput(this.plane, this.world.rings));
    this.world.update(dt, this.plane);
    this.onWeatherFrame?.(dt, this.plane.x, this.plane.y, this.plane.z);
    return this.plane.y < this.plane.groundHeight() + MENU_GROUND_CLEAR_M || this.time > DEMO_MAX_S;
  }
}
