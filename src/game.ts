import { Audio } from './audio.ts';
import { drawHUD } from './hud.ts';
import { fbm } from './noise.ts';
import { Plane } from './plane.ts';
import { Renderer } from './renderer.ts';
import type { GameState, InputState } from './types.ts';
import { World } from './world.ts';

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
  settingsFrom: 'menu' | 'paused' = 'menu';
  vaporAcc = 0;
  best = 0;
  lastT = 0;
  el: {
    mainMenu: HTMLElement;
    pauseMenu: HTMLElement;
    crashOverlay: HTMLElement;
    crashScore: HTMLElement;
    helpBox: HTMLElement;
    settingsMenu: HTMLElement;
    muteBtn: HTMLElement;
    turbBtn: HTMLElement;
    unitsBtn: HTMLElement;
    invertYBtn: HTMLElement;
    bestLine: HTMLElement;
  };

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

    this.el = {
      mainMenu: mustGetEl('mainMenu'),
      pauseMenu: mustGetEl('pauseMenu'),
      crashOverlay: mustGetEl('crashOverlay'),
      crashScore: mustGetEl('crashScore'),
      helpBox: mustGetEl('helpBox'),
      settingsMenu: mustGetEl('settingsMenu'),
      muteBtn: mustGetEl('btnMute'),
      turbBtn: mustGetEl('btnTurb'),
      unitsBtn: mustGetEl('btnUnits'),
      invertYBtn: mustGetEl('btnInvertY'),
      bestLine: mustGetEl('bestLine'),
    };
    this.el.bestLine.textContent = `best: ${this.best} rings`;

    this.bind('btnStart', () => {
      this.audio.init();
      this.audio.click();
      this.startFlight();
    });
    this.bind('btnHelp', () => {
      this.audio.click();
      this.el.helpBox.classList.toggle('hidden');
    });
    this.bind('btnMute', () => {
      this.audio.setMuted(!this.audio.muted);
      this.el.muteBtn.textContent = `Sound: ${this.audio.muted ? 'Off' : 'On'}`;
      this.saveSettings();
      this.audio.click();
    });
    this.bind('btnResume', () => {
      this.audio.click();
      this.resume();
    });
    this.bind('btnRestart', () => {
      this.audio.click();
      this.restart();
    });
    this.bind('btnQuit', () => {
      this.audio.click();
      this.toMenu();
    });
    this.bind('btnCrashRestart', () => {
      this.audio.click();
      this.restart();
    });
    this.bind('btnCrashMenu', () => {
      this.audio.click();
      this.toMenu();
    });
    this.bind('btnTurb', () => {
      this.audio.click();
      this.toggleTurbulence();
    });
    this.bind('btnUnits', () => {
      this.audio.click();
      this.toggleUnits();
    });
    this.bind('btnInvertY', () => {
      this.audio.click();
      this.toggleInvertY();
    });
    this.bind('btnSettingsMain', () => {
      this.audio.click();
      this.openSettings();
    });
    this.bind('btnSettingsPause', () => {
      this.audio.click();
      this.openSettings();
    });
    this.bind('btnSettingsBack', () => {
      this.audio.click();
      this.closeSettings();
    });

    this.lastT = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  bind(id: string, fn: () => void) {
    mustGetEl(id).addEventListener('click', fn);
  }

  loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem('skydrift_settings') || 'null') as {
        turbulence?: boolean;
        units?: string;
        invertY?: boolean;
        muted?: boolean;
      } | null;
      if (!s) return;
      if (typeof s.turbulence === 'boolean') this.turbulence = s.turbulence;
      if (s.units === 'm' || s.units === 'ft') this.units = s.units;
      if (typeof s.invertY === 'boolean') this.invertY = s.invertY;
      if (typeof s.muted === 'boolean') this.audio.setMuted(s.muted);
    } catch {
      // keep defaults
    }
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
        }),
      );
    } catch {
      // storage unavailable
    }
  }

  syncSettingButtons() {
    this.el.turbBtn.textContent = `Turbulence: ${this.turbulence ? 'On' : 'Off'}`;
    this.el.unitsBtn.textContent = `Units: ${this.units === 'm' ? 'Meters' : 'Feet'}`;
    this.el.invertYBtn.textContent = `Invert Y: ${this.invertY ? 'On' : 'Off'}`;
    this.el.muteBtn.textContent = `Sound: ${this.audio.muted ? 'Off' : 'On'}`;
  }

  toggleTurbulence() {
    this.turbulence = !this.turbulence;
    this.el.turbBtn.textContent = `Turbulence: ${this.turbulence ? 'On' : 'Off'}`;
    this.saveSettings();
  }

  toggleUnits() {
    this.units = this.units === 'm' ? 'ft' : 'm';
    this.el.unitsBtn.textContent = `Units: ${this.units === 'm' ? 'Meters' : 'Feet'}`;
    this.saveSettings();
  }

  toggleInvertY() {
    this.invertY = !this.invertY;
    this.el.invertYBtn.textContent = `Invert Y: ${this.invertY ? 'On' : 'Off'}`;
    this.saveSettings();
  }

  openSettings() {
    this.settingsFrom = this.state === 'paused' ? 'paused' : 'menu';
    this.settingsOpen = true;
    this.el.mainMenu.classList.add('hidden');
    this.el.pauseMenu.classList.add('hidden');
    this.el.settingsMenu.classList.remove('hidden');
  }

  closeSettings() {
    this.settingsOpen = false;
    this.el.settingsMenu.classList.add('hidden');
    if (this.settingsFrom === 'paused') this.el.pauseMenu.classList.remove('hidden');
    else this.el.mainMenu.classList.remove('hidden');
  }

  startFlight() {
    this.plane.reset();
    this.world = new World(this.plane);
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
    this.el.mainMenu.classList.add('hidden');
    this.el.pauseMenu.classList.add('hidden');
    this.el.crashOverlay.classList.add('hidden');
    this.el.settingsMenu.classList.add('hidden');
    this.settingsOpen = false;
  }

  restart() {
    this.startFlight();
  }

  togglePause() {
    if (this.state === 'playing' && !this.crashed) {
      this.state = 'paused';
      this.audio.silenceEngine();
      this.el.pauseMenu.classList.remove('hidden');
    } else if (this.state === 'paused') {
      this.resume();
    }
  }

  resume() {
    this.state = 'playing';
    this.el.pauseMenu.classList.add('hidden');
  }

  toMenu() {
    this.state = 'menu';
    this.crashed = false;
    this.plane.reset();
    this.renderer.camPos = null;
    this.renderer.parts.length = 0;
    this.renderer.viewMode = 'chase';
    this.el.bestLine.textContent = `best: ${this.best} rings`;
    this.audio.silenceEngine();
    this.el.pauseMenu.classList.add('hidden');
    this.el.crashOverlay.classList.add('hidden');
    this.el.settingsMenu.classList.add('hidden');
    this.settingsOpen = false;
    this.el.mainMenu.classList.remove('hidden');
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
    return {
      throttleHold: 0.62,
      pitch: Math.sin(this.time * 0.23) * 0.1,
      roll: Math.sin(this.time * 0.17) * 0.55,
      rudder: 0,
    };
  }

  loop(t: number) {
    let dt = (t - this.lastT) / 1000;
    this.lastT = t;
    if (dt > 0.05) dt = 0.05;
    this.time += dt;

    if (this.state === 'playing' && !this.crashed) {
      this.plane.update(dt, this.readInput());
      if (this.world.update(dt, this.plane)) {
        this.audio.ring();
        this.comboTimer = 12;
        this.combo = Math.min(this.combo + 1, 9);
        this.score += this.combo;
      }
      if (this.comboTimer > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) this.combo = 0;
      }
      if (this.prevY != null) {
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
        this.renderer.explode(this.plane.x, this.plane.y, this.plane.z);
        if (this.score > this.best) {
          this.best = this.score;
          try {
            localStorage.setItem('skydrift_best', String(this.best));
          } catch {
            /* ignore */
          }
          this.el.crashScore.textContent = `rings collected: ${this.score}  —  NEW BEST!`;
        } else {
          this.el.crashScore.textContent = `rings collected: ${this.score}  (best: ${this.best})`;
        }
        this.el.bestLine.textContent = `best: ${this.best} rings`;
        this.syncSettingButtons();
        this.el.crashOverlay.classList.remove('hidden');
      }
      if (this.helpTimer > 0) this.helpTimer -= dt;
    } else if (this.state === 'menu') {
      this.plane.update(dt, this.demoInput());
      if (this.plane.y < this.plane.groundHeight() + 3) this.plane.reset();
    }

    this.renderer.render(this.plane, this.world, this.time, dt);
    if (this.state === 'playing' || this.crashed) drawHUD(this.renderer.ctx, this);

    requestAnimationFrame((t2) => this.loop(t2));
  }
}
