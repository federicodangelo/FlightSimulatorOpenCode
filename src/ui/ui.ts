import type { Mode } from '../core/types.ts';
import type { Game } from '../game.ts';
import { TOD_NAMES, VIS_NAMES } from '../render/env.ts';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const BW = 280;
const BH = 42;
const GAP = 10;
const PAD = 46;
const VPAD = 38;
const LH = 23;

const HELP: [string, string][] = [
  ['W / S', 'throttle up / down'],
  ['\u2191 / \u2193', 'pitch (elevator)'],
  ['\u2190 / \u2192', 'roll (ailerons)'],
  ['A / D', 'rudder'],
  ['G / F', 'gear / flaps'],
  [', / . or Shift+\u2191\u2193', 'pitch trim (T resets)'],
  ['B / SPACE', 'wheel brakes'],
  ['C', 'chase / cockpit camera'],
  ['ESC', 'pause menu'],
  ['R', 'restart'],
];
const HELP_FOOT = [
  'Pick a mode, then Start Flight. Rings give',
  'combo multipliers. Don\u2019t stall. Don\u2019t crash.',
];

const MODES: [Mode, string, string][] = [
  ['free', 'Free Flight', 'sandbox \u2014 respawn on crash, no penalty'],
  ['rings', 'Ring Challenge', 'collect rings before the clock runs out'],
  ['landing', 'Landing Challenge', 'graded landings, points per landing'],
  ['xc', 'Cross-Country', 'fly checkpoints before time runs out'],
];

export function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class UI {
  mx = -1;
  my = -1;
  hoverAny = false;
  private clicked = false;

  constructor() {
    window.addEventListener('mousemove', (e) => {
      this.mx = e.clientX;
      this.my = e.clientY;
    });
    window.addEventListener('click', () => {
      this.clicked = true;
    });
  }

  takeClick(): boolean {
    if (!this.clicked) return false;
    this.clicked = false;
    return true;
  }

  endFrame(): void {
    document.body.style.cursor = this.hoverAny ? 'pointer' : 'default';
    this.hoverAny = false;
    this.clicked = false;
  }
}

function panel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  crash: boolean,
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 18;
  rr(ctx, cx - w / 2, cy - h / 2, w, h, 16);
  ctx.fillStyle = 'rgba(12,18,28,0.78)';
  ctx.fill();
  ctx.restore();
  rr(ctx, cx - w / 2, cy - h / 2, w, h, 16);
  ctx.strokeStyle = crash ? 'rgba(255,90,90,0.4)' : 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function spaced(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  spacing: number,
) {
  let total = 0;
  for (const ch of text) total += ctx.measureText(ch).width + spacing;
  total -= spacing;
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  for (const ch of text) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + spacing;
  }
}

function title(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  small: boolean,
  crash: boolean,
) {
  const fs = small ? 26 : 44;
  ctx.font = `800 ${fs}px ${FONT}`;
  ctx.textBaseline = 'alphabetic';
  const g = ctx.createLinearGradient(0, y - fs, 0, y);
  if (crash) {
    g.addColorStop(0, '#ff8a8a');
    g.addColorStop(1, '#ffd0d0');
  } else {
    g.addColorStop(0, '#9fd0ff');
    g.addColorStop(1, '#e8f2fb');
  }
  ctx.fillStyle = g;
  spaced(ctx, text, cx, y, small ? 4 : 10);
}

function tag(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number) {
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = '#8fb0cc';
  ctx.textBaseline = 'alphabetic';
  spaced(ctx, text, cx, y, 2);
}

function button(
  ctx: CanvasRenderingContext2D,
  ui: UI,
  cx: number,
  y: number,
  label: string,
  primary = false,
): boolean {
  const x = cx - BW / 2;
  const hov = ui.mx >= x && ui.mx <= x + BW && ui.my >= y && ui.my <= y + BH;
  if (hov) ui.hoverAny = true;
  rr(ctx, x, y, BW, BH, 9);
  if (primary) {
    const g = ctx.createLinearGradient(0, y, 0, y + BH);
    if (hov) {
      g.addColorStop(0, '#3b92de');
      g.addColorStop(1, '#24689f');
    } else {
      g.addColorStop(0, '#2f80c8');
      g.addColorStop(1, '#1c5a90');
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#4aa3e0';
  } else {
    ctx.fillStyle = hov ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  }
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#eaf4ff';
  ctx.font = `15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, y + BH / 2 + 1);
  return hov && ui.takeClick();
}

function helpBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number) {
  const h = 28 + (HELP.length + HELP_FOOT.length) * LH;
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let ty = y + 14 + LH / 2;
  for (const [key, desc] of HELP) {
    ctx.font = `bold 13.5px ${FONT}`;
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(key, x + 18, ty);
    const kw = ctx.measureText(key).width;
    ctx.font = `13.5px ${FONT}`;
    ctx.fillStyle = '#b9cfe4';
    ctx.fillText(` \u2014 ${desc}`, x + 18 + kw, ty);
    ty += LH;
  }
  for (const line of HELP_FOOT) {
    ctx.font = `13.5px ${FONT}`;
    ctx.fillStyle = '#b9cfe4';
    ctx.fillText(line, x + 18, ty);
    ty += LH;
  }
}

function mainMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = BW + PAD * 2;
  const helpH = 28 + (HELP.length + HELP_FOOT.length) * LH;
  const h = VPAD + 70 + 36 + 36 + (4 * BH + 4 * GAP) + 36 + (3 * BH + 2 * GAP) + 20 + helpH + VPAD;
  const cx = W / 2;
  const cy = H / 2;
  panel(ctx, cx, cy, w, h, false);
  let y = cy - h / 2 + VPAD;
  title(ctx, 'SKYDRIFT', cx, y + 44, false, false);
  y += 70;
  tag(ctx, 'a tiny flight simulator', cx, y + 14);
  y += 36;
  if (g.mode !== 'free') {
    const unit = g.mode === 'rings' ? 'rings' : 'points';
    tag(ctx, `best: ${g.loadBest(g.mode)} ${unit}`, cx, y + 14);
  } else tag(ctx, 'sandbox \u2014 no score', cx, y + 14);
  y += 36;
  for (const [m, name] of MODES) {
    if (button(ctx, ui, cx, y, `${g.mode === m ? '\u25b8 ' : ''}${name}`, g.mode === m)) {
      g.audio.click();
      g.setMode(m);
    }
    y += BH + GAP;
  }
  const desc = MODES.find((mm) => mm[0] === g.mode);
  tag(ctx, desc ? desc[2] : '', cx, y + 14);
  y += 36;
  if (button(ctx, ui, cx, y, 'Start Flight', true)) {
    g.audio.init();
    g.audio.click();
    g.startFlight();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Watch Demo')) {
    g.audio.init();
    g.audio.click();
    g.startDemo();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Settings')) {
    g.audio.click();
    g.openSettings();
  }
  helpBox(ctx, cx - BW / 2, y + BH + GAP + 10, BW);
}

function pauseMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = BW + PAD * 2;
  const h = VPAD + 40 + (4 * BH + 3 * GAP) + VPAD;
  const cx = W / 2;
  const cy = H / 2;
  panel(ctx, cx, cy, w, h, false);
  let y = cy - h / 2 + VPAD;
  title(ctx, 'Paused', cx, y + 26, true, false);
  y += 50;
  if (button(ctx, ui, cx, y, 'Resume', true)) {
    g.audio.click();
    g.resume();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Restart Flight')) {
    g.audio.click();
    g.restart();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Settings')) {
    g.audio.click();
    g.openSettings();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Main Menu')) {
    g.audio.click();
    g.toMenu();
  }
}

function settingsMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = BW + PAD * 2;
  const h = VPAD + 40 + (11 * BH + 10 * GAP) + VPAD;
  const cx = W / 2;
  const cy = H / 2;
  panel(ctx, cx, cy, w, h, false);
  let y = cy - h / 2 + VPAD;
  title(ctx, 'Settings', cx, y + 26, true, false);
  y += 50;
  if (button(ctx, ui, cx, y, `Turbulence: ${g.turbulence ? 'On' : 'Off'}`)) {
    g.audio.click();
    g.toggleTurbulence();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Units: ${g.units === 'm' ? 'Meters' : 'Feet'}`)) {
    g.audio.click();
    g.toggleUnits();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Invert Y: ${g.invertY ? 'On' : 'Off'}`)) {
    g.audio.click();
    g.toggleInvertY();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Sound: ${g.audio.muted ? 'Off' : 'On'}`)) {
    g.audio.click();
    g.toggleMute();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Time of Day: ${TOD_NAMES[g.tod]}`)) {
    g.audio.click();
    g.cycleTod();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Visibility: ${VIS_NAMES[g.vis]}`)) {
    g.audio.click();
    g.cycleVis();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Fuel: ${g.fuelOn ? 'On' : 'Off'}`)) {
    g.audio.click();
    g.toggleFuel();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Ring clock: ${g.ringClock}s`)) {
    g.audio.click();
    g.cycleRingClock();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Compass: ${g.compassRotate ? 'Heading-up' : 'North-up'}`)) {
    g.audio.click();
    g.toggleCompass();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Render Stats: ${g.showStats ? 'On' : 'Off'}`)) {
    g.audio.click();
    g.toggleStats();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Back', true)) {
    g.audio.click();
    g.closeSettings();
  }
}

function crashMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const over = g.over;
  const w = BW + PAD * 2;
  const h = VPAD + 40 + 36 + (2 * BH + GAP) + VPAD;
  const cx = W / 2;
  const cy = H / 2;
  panel(ctx, cx, cy, w, h, !over);
  let y = cy - h / 2 + VPAD;
  title(ctx, over ? 'Time Up' : 'Crashed', cx, y + 26, true, !over);
  y += 40;
  const label =
    g.mode === 'landing'
      ? 'landing points'
      : g.mode === 'xc'
        ? 'checkpoint points'
        : 'rings collected';
  tag(
    ctx,
    g.newBest
      ? `${label}: ${g.score}  \u2014  NEW BEST!`
      : `${label}: ${g.score}  (best: ${g.best})`,
    cx,
    y + 14,
  );
  y += 36;
  if (button(ctx, ui, cx, y, 'Restart', true)) {
    g.audio.click();
    g.restart();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Main Menu')) {
    g.audio.click();
    g.toMenu();
  }
}

export function drawMenus(ctx: CanvasRenderingContext2D, W: number, H: number, g: Game) {
  if (!g.settingsOpen && g.state === 'playing' && !g.crashed && !g.over) return;
  if (g.state === 'demo' && !g.settingsOpen) {
    const dm = MODES.find((mm) => mm[0] === g.demoMode);
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = 'rgba(143,176,204,0.75)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`attract \u2014 ${dm ? dm[1] : ''}   ESC \u2014 back to menu`, W / 2, H - 24);
    return;
  }
  ctx.fillStyle = 'rgba(8,12,20,0.35)';
  ctx.fillRect(0, 0, W, H);
  if (g.settingsOpen) settingsMenu(ctx, g.ui, g, W, H);
  else if (g.crashed || g.over) crashMenu(ctx, g.ui, g, W, H);
  else if (g.state === 'paused') pauseMenu(ctx, g.ui, g, W, H);
  else mainMenu(ctx, g.ui, g, W, H);
}
