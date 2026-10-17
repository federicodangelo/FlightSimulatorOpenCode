import { clamp, fbm, reseedTerrain, terrainHeight } from './core/noise.ts';
import { Plane } from './core/plane.ts';
import type { GameState, InputState, Ring } from './core/types.ts';
import { World } from './core/world.ts';
import { Audio } from './platform/audio.ts';
import { setTod } from './render/mesh/common.ts';
import { Renderer } from './render/renderer.ts';
import { drawHUD, drawStats } from './ui/hud.ts';
import { drawMenus, UI } from './ui/ui.ts';

function mustGetEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element: ${id}`);
  return el as T;
}

export class Game {
  renderer: Renderer;
  audio: Audio;
  plane: Plane;
  world: World;
  state: GameState = 'menu';
  score = 0;
  crashed = false;
  helpTimer = 8;
  stallTimer = 0;
  time = 0;
  keys: Record<string, boolean> = {};
  combo = 0;
  comboTimer = 0;
  turbulence = false;
  prevY: number | null = null;
  vsi = 0;
  units: 'm' | 'ft' = 'm';
  invertY = true;
  settingsOpen = false;
  newBest = false;
  showStats = false;
  tod = 0;
  fps = 60;
  vaporAcc = 0;
  trailAcc = 0;
  best = 0;
  lastT = 0;
  ui: UI;

  constructor() {
    this.renderer = new Renderer(mustGetEl('scene'));
    this.audio = new Audio();
    this.plane = new Plane();
    this.world = new World(this.plane);

    try {
      this.best = parseInt(localStorage.getItem('skydrift_best') || '0', 10) || 0;
    } catch {
      this.best = 0;
    }
    this.loadSettings();

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      this.keys[k] = true;
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'escape') {
        if (this.settingsOpen) this.closeSettings();
        else if (this.state === 'demo') this.toMenu();
        else this.togglePause();
      }
      if (k === 'r' && (this.state === 'playing' || this.crashed)) this.restart();
      if (k === 'c' && this.state === 'playing') {
        this.renderer.viewMode = this.renderer.viewMode === 'chase' ? 'cockpit' : 'chase';
        this.renderer.camPos = null;
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });
    window.addEventListener('blur', () => {
      this.keys = {};
    });

    this.ui = new UI();

    this.lastT = performance.now();
    requestAnimationFrame((t) => this.loop(t));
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
      } | null;
      if (s) {
        if (typeof s.turbulence === 'boolean') this.turbulence = s.turbulence;
        if (s.units === 'm' || s.units === 'ft') this.units = s.units;
        if (typeof s.invertY === 'boolean') this.invertY = s.invertY;
        if (typeof s.muted === 'boolean') this.audio.setMuted(s.muted);
        if (typeof s.showStats === 'boolean') this.showStats = s.showStats;
        else if (typeof s.showFps === 'boolean') this.showStats = s.showFps;
        if (typeof s.tod === 'number' && s.tod >= 0 && s.tod <= 2) this.tod = s.tod;
      }
    } catch {
      // keep defaults
    }
    setTod(this.tod);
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
    setTod(this.tod);
    this.saveSettings();
  }

  openSettings() {
    this.settingsOpen = true;
  }

  closeSettings() {
    this.settingsOpen = false;
  }

  startFlight() {
    reseedTerrain();
    this.plane.reset();
    this.world = new World(this.plane);
    this.time = 0;
    this.score = 0;
    this.crashed = false;
    this.combo = 0;
    this.comboTimer = 0;
    this.prevY = null;
    this.vsi = 0;
    this.helpTimer = 8;
    this.state = 'playing';
    this.renderer.camPos = null;
    this.renderer.parts.length = 0;
    this.renderer.shake = 0;
    this.settingsOpen = false;
    this.audio.setMusic(true);
  }

  restart() {
    this.startFlight();
  }

  startDemo() {
    reseedTerrain();
    this.plane.reset();
    this.world = new World(this.plane);
    this.time = 0;
    this.crashed = false;
    this.settingsOpen = false;
    this.state = 'demo';
    this.renderer.camPos = null;
    this.renderer.parts.length = 0;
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
    this.time = 0;
    reseedTerrain();
    this.plane.reset();
    this.world = new World(this.plane);
    this.renderer.camPos = null;
    this.renderer.parts.length = 0;
    this.renderer.viewMode = 'chase';
    this.audio.silenceEngine();
    this.audio.setMusic(false);
    this.settingsOpen = false;
  }

  readInput(): InputState {
    const k = this.keys;
    const inp: InputState = {
      throttleUp: !!k.w,
      throttleDown: !!k.s,
      pitch: (this.invertY ? -1 : 1) * ((k.arrowup ? 1 : 0) - (k.arrowdown ? 1 : 0)),
      roll: (k.arrowright ? 1 : 0) - (k.arrowleft ? 1 : 0),
      rudder: (k.d ? 1 : 0) - (k.a ? 1 : 0),
    };
    if (this.turbulence) {
      inp.turbPitch = (fbm(this.time * 0.55 + 40, 12.3) - 0.5) * 0.8;
      inp.turbRoll = (fbm(this.time * 0.45 + 90, 55.1) - 0.5) * 1.5;
    }
    return inp;
  }

  demoInput(): InputState {
    const p = this.plane;
    let tr: Ring | null = null;
    let nd = Infinity;
    for (const r of this.world.rings) {
      const d = (r.x - p.x) ** 2 + (r.y - p.y) ** 2 + (r.z - p.z) ** 2;
      if (d < nd) {
        nd = d;
        tr = r;
      }
    }
    if (!tr) return { throttleHold: 0.62, pitch: 0, roll: 0, rudder: 0 };
    const dl = Math.sqrt(nd) || 1;
    const ux = (tr.x - p.x) / dl,
      uy = (tr.y - p.y) / dl,
      uz = (tr.z - p.z) / dl;
    const lat = ux * p.R[0] + uy * p.R[1] + uz * p.R[2];
    const vert = ux * p.U[0] + uy * p.U[1] + uz * p.U[2];
    let pitch = clamp(vert * 2.2 - (p.pitch - 0.05) * 0.6, -0.9, 0.9);
    const roll = clamp(lat * 2.6 - p.roll * 1.0, -1, 1);
    const ahead = terrainHeight(p.x + p.F[0] * 220, p.z + p.F[2] * 220);
    if (p.y - ahead < 140) pitch = Math.max(pitch, 0.5);
    return { throttleHold: 0.72, pitch, roll, rudder: 0 };
  }

  loop(t: number) {
    let dt = (t - this.lastT) / 1000;
    this.lastT = t;
    if (dt > 0.05) dt = 0.05;
    this.time += dt;
    if (dt > 0) this.fps += (1 / dt - this.fps) * Math.min(1, 6 * dt);

    if (this.state === 'playing' && !this.crashed) {
      this.plane.update(dt, this.readInput());
      const pts = this.world.update(dt, this.plane);
      if (pts) {
        this.audio.ring();
        this.comboTimer = 12;
        this.combo = Math.min(this.combo + 1, 9);
        this.score += this.combo * pts;
      }
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.combo = 0;
      }
      if (this.prevY != null && dt > 0) {
        const inst = ((this.plane.y - this.prevY) / dt) * 196.85;
        this.vsi += (inst - this.vsi) * Math.min(1, 3 * dt);
      }
      this.prevY = this.plane.y;
      if (
        (Math.abs(Math.sin(this.plane.roll)) > 0.5 && this.plane.v > 55) ||
        this.plane.isStalled()
      ) {
        this.vaporAcc += dt;
        if (this.vaporAcc > 0.045) {
          this.vaporAcc = 0;
          for (const s of [1, -1]) {
            const p = this.plane;
            this.renderer.vapor(
              p.x + p.R[0] * s * 7.2 + p.U[0] * 0.75 + p.F[0] * 0.9,
              p.y + p.R[1] * s * 7.2 + p.U[1] * 0.75 + p.F[1] * 0.9,
              p.z + p.R[2] * s * 7.2 + p.U[2] * 0.75 + p.F[2] * 0.9,
            );
          }
        }
      }
      if (this.plane.v > 95) {
        this.trailAcc += dt;
        if (this.trailAcc > 0.06) {
          this.trailAcc = 0;
          const p = this.plane;
          this.renderer.vapor(
            p.x - p.F[0] * 6.4 + p.U[0] * -0.3,
            p.y - p.F[1] * 6.4 + p.U[1] * -0.3,
            p.z - p.F[2] * 6.4 + p.U[2] * -0.3,
          );
        }
      }
      if (this.plane.isStalled()) {
        this.stallTimer -= dt;
        if (this.stallTimer <= 0) {
          this.audio.stallBeep();
          this.stallTimer = 0.45;
        }
      } else {
        this.stallTimer = 0;
      }
      this.audio.setEngine(this.plane.v, this.plane.throttle);
      if (this.plane.y < this.plane.groundHeight() + 3) {
        this.crashed = true;
        this.audio.crash();
        this.audio.silenceEngine();
        if (terrainHeight(this.plane.x, this.plane.z) < 0)
          this.renderer.splash(this.plane.x, 0, this.plane.z);
        else this.renderer.explode(this.plane.x, this.plane.y, this.plane.z);
        this.newBest = this.score > this.best;
        if (this.newBest) {
          this.best = this.score;
          try {
            localStorage.setItem('skydrift_best', String(this.best));
          } catch {
            /* ignore */
          }
        }
      }
      if (this.helpTimer > 0) this.helpTimer -= dt;
    } else if (this.state === 'menu' || this.state === 'demo') {
      this.plane.update(dt, this.demoInput());
      this.world.update(dt, this.plane);
      if (this.plane.y < this.plane.groundHeight() + 3) this.plane.reset();
    }

    this.renderer.render(this.plane, this.world, this.time, dt);
    if (this.state === 'playing' || this.crashed) drawHUD(this.renderer.ctx, this);
    drawMenus(this.renderer.ctx, this.renderer.W, this.renderer.H, this);
    if (this.showStats) drawStats(this.renderer.ctx, this);
    this.ui.endFrame();

    requestAnimationFrame((t2) => this.loop(t2));
  }
}
