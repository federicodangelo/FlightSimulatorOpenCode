import { type Airport, rwyFrame } from './core/airport.ts';
import { demoInput } from './core/autopilot.ts';
import { Fuel } from './core/fuel.ts';
import { FlightFx } from './core/fx.ts';
import { GroundHandling, RIDE_H } from './core/ground.ts';
import { applyTurbulence, mapKeys } from './core/input.ts';
import {
  detectTouchdown,
  gradeLanding,
  type LandingResult,
  PatternTracker,
} from './core/landing.ts';
import { type NavReadout, navReadout, nearestAirport } from './core/nav.ts';
import { TerrainField } from './core/noise.ts';
import { Plane } from './core/plane.ts';
import { Scoring } from './core/scoring.ts';
import type { GameState, InputState, Mode } from './core/types.ts';
import { World } from './core/world.ts';
import { Audio } from './platform/audio.ts';
import { KeyInput } from './platform/input.ts';
import { Renderer } from './render/renderer.ts';
import { drawHUD, drawStats } from './ui/hud.ts';
import { drawMenus, UI } from './ui/ui.ts';

function mustGetEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element: ${id}`);
  return el as T;
}

const DEMO_MODES: Mode[] = ['rings', 'free', 'landing', 'xc'];

export class Game {
  terrain = new TerrainField();
  renderer: Renderer;
  audio: Audio;
  plane: Plane;
  world: World;
  scoring: Scoring;
  fx = new FlightFx();
  ground = new GroundHandling();
  input = new KeyInput();
  state: GameState = 'menu';
  mode: Mode = 'rings';
  demoMode: Mode = 'rings';
  demoIdx = 0;
  clock = 0;
  over = false;
  xcLeg = 0;
  ringDl: number[] = [];
  crashed = false;
  landed = false;
  lastLanding: LandingResult | null = null;
  landTimer = 0;
  landings = 0;
  pattern = new PatternTracker();
  directTo: number | null = null;
  nav: NavReadout | null = null;
  smokeTimer = 0;
  fuelOn = true;
  fuel = new Fuel();
  ringClock = 120;
  compassRotate = true;
  helpTimer = 8;
  stallTimer = 0;
  time = 0;
  turbulence = false;
  prevY: number | null = null;
  vsi = 0;
  units: 'm' | 'ft' = 'm';
  invertY = true;
  settingsOpen = false;
  pendingGear: number | null = null;
  pendingFlap: number | null = null;
  pendingTrimReset = false;
  showStats = false;
  tod = 0;
  vis = 0;
  fps = 60;
  lastT = 0;
  ui: UI;

  constructor() {
    this.renderer = new Renderer(mustGetEl('scene'), this.terrain);
    this.audio = new Audio();
    this.plane = new Plane((x, z) => this.terrain.height(x, z));
    this.world = new World(this.plane, this.terrain);
    this.scoring = new Scoring(0);
    this.loadSettings();

    this.input.attach((k) => {
      if (k === 'escape') {
        if (this.settingsOpen) this.closeSettings();
        else if (this.state === 'demo') this.toMenu();
        else if (this.over) this.toMenu();
        else this.togglePause();
      }
      if (k === 'r' && (this.state === 'playing' || this.crashed || this.over)) this.restart();
      if (k === 'tab' && this.state === 'playing') this.cycleDirectTo();
      if (k === 'g' && this.state === 'playing') this.pendingGear = this.plane.gearCmd ? 0 : 1;
      if (k === 'f' && this.state === 'playing') this.pendingFlap = (this.plane.flapDetent + 1) % 3;
      if (k === 't' && this.state === 'playing') this.pendingTrimReset = true;
      if (k === 'c' && this.state === 'playing') {
        this.renderer.viewMode = this.renderer.viewMode === 'chase' ? 'cockpit' : 'chase';
        this.renderer.camPos = null;
      }
    });

    this.ui = new UI();

    this.lastT = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  get score(): number {
    return this.scoring.score;
  }
  get combo(): number {
    return this.scoring.combo;
  }
  get best(): number {
    return this.scoring.best;
  }
  get newBest(): boolean {
    return this.scoring.newBest;
  }

  loadBest(m: Mode): number {
    try {
      const v = parseInt(localStorage.getItem(`skydrift_best_${m}`) || '0', 10) || 0;
      if (m === 'rings' && !v) {
        const old = parseInt(localStorage.getItem('skydrift_best') || '0', 10) || 0;
        if (old) {
          try {
            localStorage.setItem('skydrift_best_rings', String(old));
          } catch {
            /* ignore */
          }
          return old;
        }
      }
      return v;
    } catch {
      return 0;
    }
  }

  saveBest(m: Mode): void {
    try {
      localStorage.setItem(`skydrift_best_${m}`, String(this.scoring.best));
    } catch {
      /* ignore */
    }
  }

  loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('skydrift_settings') || 'null') as {
        turbulence?: boolean;
        units?: string;
        invertY?: boolean;
        muted?: boolean;
        showStats?: boolean;
        showFps?: boolean;
        tod?: number;
        vis?: number;
        fuelOn?: boolean;
        ringClock?: number;
        compassRotate?: boolean;
        mode?: string;
      } | null;
      if (s) {
        if (typeof s.turbulence === 'boolean') this.turbulence = s.turbulence;
        if (s.units === 'm' || s.units === 'ft') this.units = s.units;
        if (typeof s.invertY === 'boolean') this.invertY = s.invertY;
        if (typeof s.muted === 'boolean') this.audio.setMuted(s.muted);
        if (typeof s.showStats === 'boolean') this.showStats = s.showStats;
        else if (typeof s.showFps === 'boolean') this.showStats = s.showFps;
        if (typeof s.tod === 'number' && s.tod >= 0 && s.tod <= 2) this.tod = s.tod;
        if (typeof s.vis === 'number' && s.vis >= 0 && s.vis <= 2) this.vis = s.vis;
        if (typeof s.fuelOn === 'boolean') this.fuelOn = s.fuelOn;
        if (s.ringClock === 60 || s.ringClock === 120) this.ringClock = s.ringClock;
        if (typeof s.compassRotate === 'boolean') this.compassRotate = s.compassRotate;
        if (s.mode === 'free' || s.mode === 'rings' || s.mode === 'landing' || s.mode === 'xc')
          this.mode = s.mode;
      }
    } catch {
      // keep defaults
    }
    this.renderer.env.setTod(this.tod);
    this.renderer.env.setVis(this.vis);
  }

  saveSettings() {
    try {
      localStorage.setItem(
        'skydrift_settings',
        JSON.stringify({
          turbulence: this.turbulence,
          units: this.units,
          invertY: this.invertY,
          muted: this.audio.muted,
          showStats: this.showStats,
          tod: this.tod,
          vis: this.vis,
          fuelOn: this.fuelOn,
          ringClock: this.ringClock,
          compassRotate: this.compassRotate,
          mode: this.mode,
        }),
      );
    } catch {
      // storage unavailable
    }
  }

  toggleTurbulence() {
    this.turbulence = !this.turbulence;
    this.saveSettings();
  }

  toggleUnits() {
    this.units = this.units === 'm' ? 'ft' : 'm';
    this.saveSettings();
  }

  toggleInvertY() {
    this.invertY = !this.invertY;
    this.saveSettings();
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.saveSettings();
  }

  toggleStats() {
    this.showStats = !this.showStats;
    this.saveSettings();
  }

  cycleTod() {
    this.tod = (this.tod + 1) % 3;
    this.renderer.env.setTod(this.tod);
    this.saveSettings();
  }

  cycleVis() {
    this.vis = (this.vis + 1) % 3;
    this.renderer.env.setVis(this.vis);
    this.saveSettings();
  }

  toggleFuel() {
    this.fuelOn = !this.fuelOn;
    this.saveSettings();
  }

  cycleRingClock() {
    this.ringClock = this.ringClock === 120 ? 60 : 120;
    this.saveSettings();
  }

  toggleCompass() {
    this.compassRotate = !this.compassRotate;
    this.saveSettings();
  }

  setMode(m: Mode) {
    this.mode = m;
    this.saveSettings();
  }

  openSettings() {
    this.settingsOpen = true;
  }

  closeSettings() {
    this.settingsOpen = false;
  }

  cycleDirectTo() {
    const n = this.terrain.airports.length;
    if (n === 0) {
      this.directTo = null;
      return;
    }
    this.directTo = this.directTo == null ? 0 : this.directTo + 1 >= n ? null : this.directTo + 1;
  }

  spawnPlane(): void {
    const aps = this.terrain.airports;
    this.ground.reset();
    this.landed = false;
    if (aps.length === 0) {
      this.plane.reset();
      return;
    }
    const a = aps[0];
    const al = -a.len / 2 + 30;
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

  startFlight() {
    this.terrain.reseed();
    this.spawnPlane();
    this.world = new World(this.plane, this.terrain);
    this.time = 0;
    this.scoring.reset();
    this.scoring.best = this.loadBest(this.mode);
    this.crashed = false;
    this.over = false;
    this.xcLeg = this.mode === 'xc' && this.terrain.airports.length > 1 ? 1 : 0;
    this.clock = this.mode === 'rings' ? this.ringClock : this.mode === 'xc' ? 300 : 0;
    this.ringDl = this.mode === 'rings' ? this.world.rings.map(() => 45) : [];
    this.lastLanding = null;
    this.landTimer = 0;
    this.landings = 0;
    this.pattern.reset();
    this.directTo = null;
    this.nav = null;
    this.smokeTimer = 0;
    this.fuel = new Fuel();
    this.prevY = null;
    this.vsi = 0;
    this.helpTimer = 8;
    this.state = 'playing';
    this.renderer.camPos = null;
    this.renderer.clearParts();
    this.renderer.shake = 0;
    this.settingsOpen = false;
    this.audio.setMusic(true);
  }

  restart() {
    this.startFlight();
  }

  startDemo() {
    this.demoIdx = (this.demoIdx + 1) % DEMO_MODES.length;
    this.demoMode = DEMO_MODES[this.demoIdx];
    this.terrain.reseed();
    this.plane.reset();
    this.world = new World(this.plane, this.terrain);
    this.time = 0;
    this.crashed = false;
    this.settingsOpen = false;
    this.state = 'demo';
    this.renderer.camPos = null;
    this.renderer.clearParts();
    this.renderer.shake = 0;
    this.audio.silenceEngine();
    this.audio.setMusic(true);
  }

  togglePause() {
    if (this.state === 'playing' && !this.crashed) {
      this.state = 'paused';
      this.audio.silenceEngine();
      this.audio.setMusic(false);
    } else if (this.state === 'paused') {
      this.resume();
    }
  }

  resume() {
    this.state = 'playing';
    this.audio.setMusic(true);
  }

  toMenu() {
    this.state = 'menu';
    this.crashed = false;
    this.over = false;
    this.time = 0;
    this.terrain.reseed();
    this.plane.reset();
    this.world = new World(this.plane, this.terrain);
    this.renderer.camPos = null;
    this.renderer.clearParts();
    this.renderer.viewMode = 'chase';
    this.audio.silenceEngine();
    this.audio.setMusic(false);
    this.settingsOpen = false;
  }

  readInput(): InputState {
    const inp = mapKeys(this.input.keys, this.invertY);
    if (this.pendingGear != null) {
      inp.gearSet = this.pendingGear;
      this.pendingGear = null;
    }
    if (this.pendingFlap != null) {
      inp.flapSet = this.pendingFlap;
      this.pendingFlap = null;
    }
    inp.trimUp = inp.trimUp || !!this.input.keys[','];
    inp.trimDown = inp.trimDown || !!this.input.keys['.'];
    if (this.pendingTrimReset) {
      inp.trimReset = true;
      this.pendingTrimReset = false;
    }
    inp.brake = inp.brake || !!this.input.keys[' '];
    if (this.fuelOn && this.fuel.empty()) inp.throttleHold = 0;
    const st = this.landed ? null : this.world.weather.stormAt(this.plane.x, this.plane.z);
    if (st) {
      applyTurbulence(inp, this.time * 2.3 + 700);
      inp.turbPitch = (inp.turbPitch ?? 0) * 2.4;
      inp.turbRoll = (inp.turbRoll ?? 0) * 2.4;
    } else if (this.turbulence && !this.landed) applyTurbulence(inp, this.time);
    return inp;
  }

  crash() {
    this.ground.phase = 'crashed';
    this.audio.crash();
    this.audio.silenceEngine();
    if (this.terrain.height(this.plane.x, this.plane.z) < 0)
      this.renderer.splash(this.plane.x, 0, this.plane.z);
    else this.renderer.explode(this.plane.x, this.plane.y, this.plane.z);
    if (this.mode === 'free') {
      this.spawnPlane();
      this.scoring.combo = 0;
      this.scoring.comboTimer = 0;
      this.prevY = null;
      this.vsi = 0;
      this.renderer.shake = 0;
      return;
    }
    this.crashed = true;
    if (this.scoring.checkBest()) this.saveBest(this.mode);
  }

  finish() {
    this.over = true;
    this.audio.silenceEngine();
    this.audio.setMusic(false);
    if (this.scoring.checkBest()) this.saveBest(this.mode);
  }

  loop(t: number) {
    let dt = (t - this.lastT) / 1000;
    this.lastT = t;
    if (dt > 0.05) dt = 0.05;
    this.time += dt;
    if (dt > 0) this.fps += (1 / dt - this.fps) * Math.min(1, 6 * dt);

    if (this.state === 'playing' && !this.crashed && !this.over) {
      const wv = this.world.weather.windVec();
      this.plane.wind = [wv[0], 0, wv[1]];
      this.plane.update(dt, this.readInput());
      if (this.fuelOn) {
        this.fuel.update(dt, this.plane.throttle);
        if (this.landed) this.fuel.refuel(dt);
      }
      const pts = this.world.update(dt, this.plane);
      if (pts && this.mode === 'rings') {
        this.audio.ring();
        this.scoring.addRing(pts);
      }
      if (this.mode === 'rings') {
        for (let i = 0; i < this.ringDl.length; i++) {
          this.ringDl[i] -= dt;
          if (this.ringDl[i] <= 0) {
            const r = this.world.rings[i];
            if (r) this.world.spawner.spawn(r, this.plane);
            this.ringDl[i] = 45;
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
            if (Math.hypot(cp.x - this.plane.x, cp.z - this.plane.z) < 400) {
              this.scoring.addBonus(500);
              this.clock += 30;
              this.xcLeg++;
              this.audio.ring();
            }
          }
        }
      }
      this.scoring.update(dt);
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.3;
        for (const a of this.terrain.airports) {
          if (Math.hypot(a.x - this.plane.x, a.z - this.plane.z) > 2200) continue;
          const f = rwyFrame(a);
          const al = -70,
            la = a.wid / 2 + 62;
          this.renderer.emit(
            a.x + f.ax * al + f.px * la,
            a.padH + 18,
            a.z + f.az * al + f.pz * la,
            wv[0],
            2.2,
            wv[1],
            2.4,
            5,
            0,
          );
        }
      }
      if (this.prevY != null && dt > 0) {
        const inst = this.landed ? 0 : ((this.plane.y - this.prevY) / dt) * 196.85;
        this.vsi += (inst - this.vsi) * Math.min(1, 3 * dt);
      }
      this.prevY = this.plane.y;
      const hum = this.world.weather.humidity(this.plane.x, this.plane.z, this.plane.y);
      const fx = this.fx.update(dt, this.plane, hum);
      if (fx.wings) {
        const p = this.plane;
        for (const s of [1, -1]) {
          this.renderer.vapor(
            p.x + p.R[0] * s * 7.2 + p.U[0] * 0.75 + p.F[0] * 0.9,
            p.y + p.R[1] * s * 7.2 + p.U[1] * 0.75 + p.F[1] * 0.9,
            p.z + p.R[2] * s * 7.2 + p.U[2] * 0.75 + p.F[2] * 0.9,
          );
        }
      }
      if (fx.tail) {
        const p = this.plane;
        this.renderer.vapor(
          p.x - p.F[0] * 6.4 + p.U[0] * -0.3,
          p.y - p.F[1] * 6.4 + p.U[1] * -0.3,
          p.z - p.F[2] * 6.4 + p.U[2] * -0.3,
        );
      }
      if (this.plane.isStalled() && !this.landed) {
        this.stallTimer -= dt;
        if (this.stallTimer <= 0) {
          this.audio.stallBeep();
          this.stallTimer = 0.45;
        }
      } else {
        this.stallTimer = 0;
      }
      this.audio.setEngine(this.plane.v, this.plane.throttle);
      const ev = this.ground.update(this.plane, dt, this.terrain.airports);
      this.landed = this.ground.phase === 'onGround';
      if (this.landed) {
        const dec = Math.min(1, ((12 + this.plane.v * 0.35) * dt) / Math.max(this.plane.v, 1));
        this.plane.vx *= 1 - dec;
        this.plane.vz *= 1 - dec;
      }
      if (ev) {
        if (ev.type === 'crash') {
          this.crash();
        } else if (ev.type === 'touchdown') {
          const td = detectTouchdown(this.plane, this.terrain.airports);
          const res = td ? gradeLanding(td) : null;
          if (res) {
            this.lastLanding = res;
            this.landTimer = 6;
            this.landings++;
            this.scoring.addBonus(res.pts);
            this.pattern.reset();
            this.audio.ring();
          }
        } else if (ev.type === 'bounce') {
          this.renderer.shake = Math.max(this.renderer.shake, 0.4);
        }
      }
      if (!this.crashed) {
        let na: Airport | null = null;
        let nd = 3000;
        for (const a of this.terrain.airports) {
          const d = Math.hypot(a.x - this.plane.x, a.z - this.plane.z);
          if (d < nd) {
            nd = d;
            na = a;
          }
        }
        if (na) {
          const pp = this.pattern.update(na, this.plane.x, this.plane.z, this.plane.yaw);
          if (pp) this.scoring.addBonus(pp);
        } else this.pattern.reset();
      }
      const aps = this.terrain.airports;
      if (this.mode === 'xc' && aps.length > 0) {
        const tgt = aps[this.xcLeg % aps.length];
        this.nav = navReadout(
          tgt,
          this.plane.x,
          this.plane.y,
          this.plane.z,
          Math.atan2(tgt.x - this.plane.x, tgt.z - this.plane.z),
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
            )
          : null;
      } else if (this.mode === 'landing') {
        const tgt = nearestAirport(aps, this.plane.x, this.plane.z);
        this.nav = tgt ? navReadout(tgt, this.plane.x, this.plane.y, this.plane.z, tgt.hdg) : null;
      } else this.nav = null;
      if (this.landTimer > 0) this.landTimer -= dt;
      if (this.helpTimer > 0) this.helpTimer -= dt;
    } else if (this.state === 'menu' || this.state === 'demo') {
      this.plane.update(dt, demoInput(this.plane, this.world.rings));
      this.world.update(dt, this.plane);
      if (this.state === 'demo' && (this.plane.y < this.plane.groundHeight() + 3 || this.time > 40))
        this.startDemo();
      else if (this.plane.y < this.plane.groundHeight() + 3) this.plane.reset();
    }

    this.renderer.render(this.plane, this.world, this.time, dt);
    if (this.state === 'playing' || this.crashed) drawHUD(this.renderer.ctx, this);
    drawMenus(this.renderer.ctx, this.renderer.W, this.renderer.H, this);
    if (this.showStats) drawStats(this.renderer.ctx, this);
    this.ui.endFrame();

    requestAnimationFrame((t2) => this.loop(t2));
  }
}
