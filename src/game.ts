import { type GamepadType, KeyAxisRamp, mapKeys, mapTouch } from './core/input.ts';
import {
  actionForKey,
  defaultKeymap,
  type KeyAction,
  type KeyMap,
  parseKeymap,
  rebind,
  serializeKeymap,
} from './core/keymap.ts';
import { mulberry32 } from './core/noise.ts';
import { blendPose, type PoseSample } from './core/rigidbody.ts';
import { type SimEvent, Simulation } from './core/sim.ts';
import { TerrainFieldFbm } from './core/terrain.ts';
import type { GameState, InputState, Mode } from './core/types.ts';
import { Audio } from './platform/audio.ts';
import { GamepadInput, KeyInput } from './platform/input.ts';
import { TouchInput } from './platform/touch.ts';
import { Renderer } from './render/renderer.ts';
import { drawGlNotice, drawHUD, drawStats } from './ui/hud.ts';
import { drawMenus, UI } from './ui/ui.ts';

function mustGetEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element: ${id}`);
  return el as T;
}

const DEMO_MODES: Mode[] = ['rings', 'free', 'landing', 'xc'];
const FIXED_DT = 1 / 60;
const MAX_STEPS = 5;
const MOUSE_PAN_RATE = 0.0022;
const DRAG_MOVED_PX = 3;
const MAX_FRAME_DT_S = 0.05;
const FPS_SMOOTH_RATE = 6;
const BOUNCE_SHAKE = 0.4;
const TOD_STAGES = 3;
const VIS_STAGES = 3;

export class Game {
  public terrain = new TerrainFieldFbm();
  // Seed of the world currently loaded. 'Start Flight' rolls a new one;
  // 'Restart Flight' reuses it, so a retry replays the same terrain, airports,
  // weather and ring layout instead of rerolling an easier world.
  private worldSeed = (Math.random() * 0x7fffffff) | 0;
  public sim: Simulation;
  public renderer: Renderer;
  public audio: Audio;
  public input = new KeyInput();
  private gamepad = new GamepadInput();
  public gpState: InputState | null = null;
  public gpActive = false;
  public gpType: GamepadType = 'generic';
  public touch = new TouchInput();
  public keymap: KeyMap = defaultKeymap();
  public bindsOpen = false;
  public bindAction: KeyAction | null = null;
  public state: GameState = 'menu';
  public demoMode: Mode = 'rings';
  private demoIdx = 0;
  public compassRotate = true;
  private mDrag = false;
  private mDragMoved = false;
  private bgAutoPaused = false;
  private time = 0;
  public units: 'm' | 'ft' = 'm';
  public invertY = true;
  public assistOn = true;
  private kAxes = { pitch: new KeyAxisRamp(), roll: new KeyAxisRamp(), rudder: new KeyAxisRamp() };
  public settingsOpen = false;
  public showStats = false;
  public tod = 0;
  public vis = 0;
  public drawDist = 2;
  public lodOn = true;
  public waterHi = true;
  public fps = 60;
  private lastT = 0;
  private acc = 0;
  private prevPose: PoseSample | null = null;
  private authPose: PoseSample | null = null;
  public ui: UI;

  constructor() {
    this.sim = new Simulation(this.terrain);
    // The camera draws its shake jitter from an injected stream (core never
    // reaches for Math.random); this one lives as long as the renderer.
    this.renderer = new Renderer(mustGetEl('scene'), this.terrain, mulberry32(this.worldSeed));
    this.audio = new Audio();
    this.loadSettings();
    // Weather lockstep: feed every world.update() call site (step/menu/demo,
    // including fixed-timestep multi-steps) into the chunk workers' mirrors.
    this.sim.onWeatherFrame = (dt, x, y, z) => {
      this.renderer.mirrorWeatherFrame(this.world, dt, x, y, z);
    };

    this.input.attach((k) => {
      // Any key press is a user gesture, which is what a suspended AudioContext
      // needs before it will make a sound.
      this.audio.resume();
      if (this.bindAction) {
        if (k !== 'escape' && !['shift', 'control', 'alt', 'meta'].includes(k)) {
          rebind(this.keymap, this.bindAction, k);
          this.saveKeymap();
        }
        this.bindAction = null;
        return;
      }
      if (k === 'escape') {
        if (this.bindsOpen) this.closeBinds();
        else if (this.settingsOpen) this.closeSettings();
        else if (this.state === 'demo') this.toMenu();
        else if (this.over) this.toMenu();
        else this.togglePause();
      }
      const act = actionForKey(this.keymap, k);
      if (act === 'directTo' && this.state === 'playing') this.sim.cycleDirectTo();
      else if (act === 'gear' && this.state === 'playing')
        this.sim.setGear(this.plane.gearCmd ? 0 : 1);
      else if (act === 'flaps' && this.state === 'playing') this.sim.cycleFlaps();
      else if (act === 'trimReset' && this.state === 'playing') this.sim.resetTrim();
      else if (act === 'view' && this.state === 'playing') this.toggleView();
    });

    this.renderer.cv.addEventListener('click', () => {
      this.audio.resume();
      if (
        this.state === 'playing' &&
        this.renderer.viewMode === 'cockpit' &&
        !this.crashed &&
        !this.over &&
        !document.pointerLockElement &&
        !this.mDragMoved
      ) {
        this.renderer.cv.requestPointerLock();
      }
    });
    this.renderer.cv.addEventListener('mousedown', (e) => {
      if (
        e.button === 0 &&
        this.state === 'playing' &&
        !this.settingsOpen &&
        this.mDrag === false
      ) {
        this.mDrag = true;
        this.mDragMoved = false;
        this.renderer.cam.panHold = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.mDrag) {
        this.mDrag = false;
        this.renderer.cam.panHold = false;
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.renderer.cv) {
        this.renderer.cam.addPan(e.movementX * MOUSE_PAN_RATE, -e.movementY * MOUSE_PAN_RATE);
      } else if (this.mDrag) {
        if (Math.abs(e.movementX) + Math.abs(e.movementY) > DRAG_MOVED_PX) this.mDragMoved = true;
        this.renderer.cam.addPan(e.movementX * MOUSE_PAN_RATE, -e.movementY * MOUSE_PAN_RATE);
      }
    });
    this.touch.attach(this.renderer.cv, () => this.state === 'playing' && !this.settingsOpen);

    // A lost WebGL context stops the 3D view dead: pause the flight rather than
    // let the plane keep flying (and crash) behind a black window.
    this.renderer.onGlLost = () => {
      if (this.state === 'playing' && !this.crashed) this.togglePause();
    };

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.bgAutoPaused = false;
        if (this.state === 'playing' && !this.crashed) {
          this.togglePause();
          this.bgAutoPaused = true;
        } else if (this.state === 'playing' || this.state === 'demo') {
          this.audio.setMusic(false);
        }
      } else if (this.bgAutoPaused) {
        this.bgAutoPaused = false;
        this.resume();
      } else if (this.state === 'playing' || this.state === 'demo') {
        this.audio.setMusic(true);
      }
    });

    this.ui = new UI();

    this.lastT = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  public get plane() {
    return this.sim.plane;
  }
  public get world() {
    return this.sim.world;
  }
  public get scoring() {
    return this.sim.scoring;
  }
  public get fuel() {
    return this.sim.fuel;
  }
  public get ground() {
    return this.sim.ground;
  }
  public get pattern() {
    return this.sim.pattern;
  }
  public get mode() {
    return this.sim.mode;
  }
  public get clock() {
    return this.sim.clock;
  }
  public get ringDl() {
    return this.sim.ringDl;
  }
  public get xcLeg() {
    return this.sim.xcLeg;
  }
  public get crashed() {
    return this.sim.crashed;
  }
  public get over() {
    return this.sim.over;
  }
  public get landed() {
    return this.sim.landed;
  }
  public get lastLanding() {
    return this.sim.lastLanding;
  }
  public get landTimer() {
    return this.sim.landTimer;
  }
  public get landings() {
    return this.sim.landings;
  }
  public get directTo() {
    return this.sim.directTo;
  }
  public get nav() {
    return this.sim.nav;
  }
  public get vsi() {
    return this.sim.vsi;
  }
  public get helpTimer() {
    return this.sim.helpTimer;
  }
  public get fuelOn() {
    return this.sim.fuelOn;
  }
  public get turbulence() {
    return this.sim.turbulence;
  }
  public get score(): number {
    return this.sim.scoring.score;
  }
  public get combo(): number {
    return this.sim.scoring.combo;
  }
  public get best(): number {
    return this.sim.scoring.best;
  }
  public get newBest(): boolean {
    return this.sim.scoring.newBest;
  }

  public loadBest(m: Mode): number {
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

  private saveBest(m: Mode): void {
    try {
      localStorage.setItem(`skydrift_best_${m}`, String(this.sim.scoring.best));
    } catch {
      /* ignore */
    }
  }

  private loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('skydrift_settings') || 'null') as {
        turbulence?: boolean;
        units?: string;
        invertY?: boolean;
        assist?: boolean;
        muted?: boolean;
        showStats?: boolean;
        showFps?: boolean;
        tod?: number;
        vis?: number;
        drawDist?: number;
        lodOn?: boolean;
        waterHi?: boolean;
        fuelOn?: boolean;
        compassRotate?: boolean;
        mode?: string;
      } | null;
      if (s) {
        if (typeof s.turbulence === 'boolean') this.sim.turbulence = s.turbulence;
        if (s.units === 'm' || s.units === 'ft') this.units = s.units;
        if (typeof s.invertY === 'boolean') this.invertY = s.invertY;
        if (typeof s.assist === 'boolean') this.assistOn = s.assist;
        if (typeof s.muted === 'boolean') this.audio.setMuted(s.muted);
        if (typeof s.showStats === 'boolean') this.showStats = s.showStats;
        else if (typeof s.showFps === 'boolean') this.showStats = s.showFps;
        if (typeof s.tod === 'number' && s.tod >= 0 && s.tod < TOD_STAGES) this.tod = s.tod;
        if (typeof s.vis === 'number' && s.vis >= 0 && s.vis < VIS_STAGES) this.vis = s.vis;
        if (typeof s.drawDist === 'number' && s.drawDist >= 1 && s.drawDist <= 4)
          this.drawDist = Math.round(s.drawDist);
        if (typeof s.lodOn === 'boolean') this.lodOn = s.lodOn;
        if (typeof s.waterHi === 'boolean') this.waterHi = s.waterHi;
        if (typeof s.fuelOn === 'boolean') this.sim.fuelOn = s.fuelOn;
        if (typeof s.compassRotate === 'boolean') this.compassRotate = s.compassRotate;
        if (s.mode === 'free' || s.mode === 'rings' || s.mode === 'landing' || s.mode === 'xc')
          this.sim.mode = s.mode;
      }
      this.keymap = parseKeymap(localStorage.getItem('skydrift_keymap'));
    } catch {
      // keep defaults
    }
    this.renderer.env.setTod(this.tod);
    this.renderer.env.setVis(this.vis);
    this.renderer.setDrawDistance(this.drawDist);
    this.renderer.setLodEnabled(this.lodOn);
    this.renderer.setWaterQuality(this.waterHi);
    this.sim.plane.assist = this.assistOn;
  }

  private saveKeymap(): void {
    try {
      localStorage.setItem('skydrift_keymap', serializeKeymap(this.keymap));
    } catch {
      // storage unavailable
    }
  }

  public openBinds(): void {
    this.bindsOpen = true;
    this.bindAction = null;
    this.ui.navFocus = -1;
  }

  public closeBinds(): void {
    this.bindsOpen = false;
    this.bindAction = null;
    this.ui.navFocus = -1;
  }

  public resetKeymap(): void {
    this.keymap = defaultKeymap();
    this.saveKeymap();
  }

  private saveSettings() {
    try {
      localStorage.setItem(
        'skydrift_settings',
        JSON.stringify({
          turbulence: this.sim.turbulence,
          units: this.units,
          invertY: this.invertY,
          assist: this.assistOn,
          muted: this.audio.muted,
          showStats: this.showStats,
          tod: this.tod,
          vis: this.vis,
          drawDist: this.drawDist,
          lodOn: this.lodOn,
          waterHi: this.waterHi,
          fuelOn: this.sim.fuelOn,
          compassRotate: this.compassRotate,
          mode: this.sim.mode,
        }),
      );
    } catch {
      // storage unavailable
    }
  }

  public toggleTurbulence() {
    this.sim.turbulence = !this.sim.turbulence;
    this.saveSettings();
  }

  public toggleUnits() {
    this.units = this.units === 'm' ? 'ft' : 'm';
    this.saveSettings();
  }

  public toggleInvertY() {
    this.invertY = !this.invertY;
    this.saveSettings();
  }

  public toggleAssist() {
    this.assistOn = !this.assistOn;
    this.sim.plane.assist = this.assistOn;
    this.saveSettings();
  }

  public toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.saveSettings();
  }

  public toggleStats() {
    this.showStats = !this.showStats;
    this.saveSettings();
  }

  public cycleTod() {
    this.tod = (this.tod + 1) % TOD_STAGES;
    this.renderer.env.setTod(this.tod);
    this.saveSettings();
  }

  public cycleVis() {
    this.vis = (this.vis + 1) % VIS_STAGES;
    this.renderer.env.setVis(this.vis);
    this.saveSettings();
  }

  public cycleDrawDist() {
    this.drawDist = (this.drawDist % 4) + 1;
    this.renderer.setDrawDistance(this.drawDist);
    this.saveSettings();
  }

  public toggleLod() {
    this.lodOn = !this.lodOn;
    this.renderer.setLodEnabled(this.lodOn);
    this.saveSettings();
  }

  public toggleWaterQuality() {
    this.waterHi = !this.waterHi;
    this.renderer.setWaterQuality(this.waterHi);
    this.saveSettings();
  }

  public toggleFuel() {
    this.sim.fuelOn = !this.sim.fuelOn;
    this.saveSettings();
  }

  public toggleCompass() {
    this.compassRotate = !this.compassRotate;
    this.saveSettings();
  }

  public setMode(m: Mode) {
    this.sim.mode = m;
    this.saveSettings();
  }

  public openSettings() {
    this.settingsOpen = true;
    this.ui.modeOpen = false;
    this.ui.navFocus = -1;
  }

  public closeSettings() {
    this.settingsOpen = false;
    this.ui.navFocus = -1;
  }

  public startFlight(freshWorld = true) {
    if (freshWorld) this.worldSeed = (Math.random() * 0x7fffffff) | 0;
    // One stream drives terrain, weather, rings and flocks for this flight, so
    // the world is reproducible from worldSeed alone.
    this.sim.start(this.mode, mulberry32(this.worldSeed));
    this.sim.scoring.best = this.loadBest(this.mode);
    this.state = 'playing';
    this.time = 0;
    this.acc = 0;
    this.prevPose = null;
    this.renderer.camPos = null;
    this.renderer.cam.resetPan();
    this.touch.reset();
    this.kAxes.pitch.reset();
    this.kAxes.roll.reset();
    this.kAxes.rudder.reset();
    this.renderer.clearParts();
    this.renderer.shake = 0;
    this.settingsOpen = false;
    this.ui.modeOpen = false;
    this.ui.navFocus = -1;
    this.audio.setMusic(true);
  }

  public restart() {
    // Reuse the seed: after a crash the retry is the same airport, legs and
    // ring layout, only with the clock and score reset.
    this.startFlight(false);
  }

  public startDemo() {
    this.demoIdx = (this.demoIdx + 1) % DEMO_MODES.length;
    this.demoMode = DEMO_MODES[this.demoIdx];
    this.sim.startDemo();
    this.state = 'demo';
    this.time = 0;
    this.settingsOpen = false;
    this.renderer.camPos = null;
    this.renderer.clearParts();
    this.renderer.shake = 0;
    this.audio.silenceEngine();
    this.audio.setMusic(true);
  }

  public togglePause() {
    if (this.state === 'playing' && !this.crashed) {
      this.state = 'paused';
      this.ui.navFocus = -1;
      if (document.pointerLockElement) document.exitPointerLock();
      this.touch.reset();
      this.audio.silenceEngine();
      this.audio.setMusic(false);
    } else if (this.state === 'paused') {
      this.resume();
    }
  }

  public resume() {
    this.state = 'playing';
    this.ui.navFocus = -1;
    this.audio.setMusic(true);
  }

  public toMenu() {
    this.state = 'menu';
    this.ui.navFocus = -1;
    this.sim.toMenu();
    this.time = 0;
    this.renderer.camPos = null;
    this.renderer.cam.resetPan();
    if (document.pointerLockElement) document.exitPointerLock();
    this.touch.reset();
    this.renderer.clearParts();
    this.renderer.viewMode = 'chase';
    this.audio.silenceEngine();
    this.audio.setMusic(false);
    this.settingsOpen = false;
    this.bindsOpen = false;
    this.bindAction = null;
    this.ui.modeOpen = false;
  }

  public toggleView(): void {
    if (this.state !== 'playing') return;
    this.renderer.viewMode = this.renderer.viewMode === 'chase' ? 'cockpit' : 'chase';
    this.renderer.camPos = null;
    this.renderer.cam.resetPan();
    if (this.renderer.viewMode === 'chase' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  private gamepadButton(b: number): void {
    const menu =
      this.state === 'menu' ||
      this.state === 'paused' ||
      this.crashed ||
      this.over ||
      this.settingsOpen;
    if (menu) {
      this.ui.navActive = true;
      if (b === 12) this.ui.navFocus = Math.max(0, this.ui.navFocus - 1);
      else if (b === 13)
        this.ui.navFocus = Math.min(this.ui.navRects.length - 1, Math.max(0, this.ui.navFocus) + 1);
      else if (b === 0 && this.ui.navFocus >= 0 && this.ui.navFocus < this.ui.navRects.length) {
        const r = this.ui.navRects[this.ui.navFocus];
        this.ui.clickAt(r.x + r.w / 2, r.y + r.h / 2);
      } else if (b === 1) {
        if (this.bindsOpen) this.closeBinds();
        else if (this.settingsOpen) this.closeSettings();
        else if (this.ui.modeOpen) this.ui.modeOpen = false;
        else if (this.state === 'playing') this.togglePause();
        else if (this.state === 'paused') this.resume();
      } else if (b === 9) {
        if (this.bindsOpen) this.closeBinds();
        else if (this.settingsOpen) this.closeSettings();
        else if (this.over) this.toMenu();
        else this.togglePause();
      }
      return;
    }
    if (b === 0 && this.state === 'playing') this.sim.setGear(this.plane.gearCmd ? 0 : 1);
    else if (b === 1 && this.state === 'playing') this.sim.cycleFlaps();
    else if (b === 2 && this.state === 'playing') this.sim.resetTrim();
    else if (b === 8 && this.state === 'playing') this.toggleView();
    else if (b === 14 && this.state === 'playing') this.sim.cycleDirectTo(-1);
    else if (b === 15 && this.state === 'playing') this.sim.cycleDirectTo(1);
    else if (b === 1 && this.state === 'demo') this.toMenu();
    else if (b === 9 && this.state === 'demo') this.toMenu();
    else if (b === 9) this.togglePause();
  }

  private readInput(dt: number): InputState {
    const inp = mapKeys(this.input.keys, this.invertY, this.keymap);
    inp.pitch = this.kAxes.pitch.sample(inp.pitch ?? 0, dt);
    inp.roll = this.kAxes.roll.sample(inp.roll ?? 0, dt);
    inp.rudder = this.kAxes.rudder.sample(inp.rudder ?? 0, dt);
    const gp = this.gpState;
    if (gp) {
      if (gp.pitch) inp.pitch = gp.pitch;
      if (gp.roll) inp.roll = gp.roll;
      if (gp.rudder) inp.rudder = gp.rudder;
      inp.throttleUp = !!(inp.throttleUp || gp.throttleUp);
      inp.throttleDown = !!(inp.throttleDown || gp.throttleDown);
      inp.trimUp = !!(inp.trimUp || gp.trimUp);
      inp.trimDown = !!(inp.trimDown || gp.trimDown);
      inp.brake = !!(inp.brake || gp.brake);
    }
    const ts = this.touch.state;
    if (ts.active) {
      const t = mapTouch(ts.stickX, ts.stickY, ts.throttle, this.invertY);
      if (t.pitch) inp.pitch = t.pitch;
      if (t.roll) inp.roll = t.roll;
      if (t.throttleHold != null) inp.throttleHold = t.throttleHold;
    }
    return inp;
  }

  private handleEvent(e: SimEvent): void {
    switch (e.type) {
      case 'ring':
      case 'checkpoint':
      case 'touchdown':
        this.audio.ring();
        break;
      case 'pattern':
      case 'liftoff':
        break;
      case 'bounce':
        this.renderer.shake = Math.max(this.renderer.shake, BOUNCE_SHAKE);
        break;
      case 'crash':
        this.audio.crash();
        this.audio.silenceEngine();
        if (e.water) this.renderer.splash(e.x, 0, e.z);
        else this.renderer.explode(e.x, e.y, e.z, this.plane.vx, this.plane.vy, this.plane.vz);
        if (this.sim.scoring.checkBest()) this.saveBest(this.mode);
        break;
      case 'finish':
        this.audio.silenceEngine();
        this.audio.setMusic(false);
        if (this.sim.scoring.checkBest()) this.saveBest(this.mode);
        break;
      case 'stallBeep':
        this.audio.stallBeep();
        break;
      case 'vapor':
        this.renderer.vapor(e.x, e.y, e.z);
        break;
      case 'smoke':
        this.renderer.emit(e.x, e.y, e.z, e.vx, e.vy, e.vz, 2.4, 5, 0);
        break;
    }
  }

  private snapshotPose(): PoseSample {
    const p = this.plane;
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      F: [p.F[0], p.F[1], p.F[2]],
      R: [p.R[0], p.R[1], p.R[2]],
      U: [p.U[0], p.U[1], p.U[2]],
    };
  }

  private applyInterp(alpha: number) {
    const cur = this.snapshotPose();
    this.authPose = cur;
    const b = blendPose(this.prevPose as PoseSample, cur, alpha);
    const p = this.plane;
    p.x = b.x;
    p.y = b.y;
    p.z = b.z;
    p.F = b.F;
    p.R = b.R;
    p.U = b.U;
  }

  private restorePose() {
    const a = this.authPose;
    if (!a) return;
    const p = this.plane;
    p.x = a.x;
    p.y = a.y;
    p.z = a.z;
    p.F = a.F;
    p.R = a.R;
    p.U = a.U;
    this.authPose = null;
  }

  private loop(t: number) {
    let dt = (t - this.lastT) / 1000;
    this.lastT = t;
    if (dt > MAX_FRAME_DT_S) dt = MAX_FRAME_DT_S;
    this.time += dt;
    if (dt > 0) this.fps += (1 / dt - this.fps) * Math.min(1, FPS_SMOOTH_RATE * dt);

    const gp = this.gamepad.poll(this.invertY);
    this.gpState = gp.state;
    this.gpActive = gp.state != null;
    this.gpType = gp.type;
    for (const b of gp.pressed) this.gamepadButton(b);

    let interp = false;
    if (this.state === 'playing' && !this.crashed && !this.over) {
      const input = this.readInput(dt);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < MAX_STEPS) {
        this.prevPose = this.snapshotPose();
        this.sim.step(FIXED_DT, input);
        this.acc -= FIXED_DT;
        steps++;
      }
      if (steps === MAX_STEPS) this.acc = 0;
      this.audio.setEngine(this.plane.v, this.plane.throttle);
      for (const e of this.sim.drainEvents()) this.handleEvent(e);
      interp = this.prevPose != null;
    } else if (this.state === 'menu' || this.state === 'demo') {
      this.acc = 0;
      this.prevPose = null;
      if (this.state === 'demo') {
        if (this.sim.demoStep(dt)) this.startDemo();
      } else this.sim.menuStep(dt);
    }

    if (interp) this.applyInterp(this.acc / FIXED_DT);
    this.renderer.render(this.plane, this.world, this.time, dt);
    if (interp) this.restorePose();
    if (this.state === 'playing' || this.crashed) drawHUD(this.renderer.ctx, this);
    drawMenus(this.renderer.ctx, this.renderer.W, this.renderer.H, this);
    if (this.showStats) drawStats(this.renderer.ctx, this);
    // Last, so a dead graphics context is impossible to mistake for a dark
    // scene: no amount of menu clicking hides what happened.
    const glNote = this.renderer.glNote;
    if (glNote) drawGlNotice(this.renderer.ctx, this.renderer.W, this.renderer.H, glNote);
    this.ui.endFrame();

    requestAnimationFrame((t2) => this.loop(t2));
  }
}
