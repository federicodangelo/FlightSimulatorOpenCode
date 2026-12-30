import { type GamepadLabels, GP_LABELS } from '../core/input.ts';
import { KEY_ACTIONS, KEY_LABELS, type KeyAction, type KeyMap } from '../core/keymap.ts';
import type { Mode } from '../core/types.ts';
import type { Game } from '../game.ts';
import { TOD_NAMES, VIS_NAMES } from '../render/env.ts';
import { BH, BW, buttonH, GAP, keyRowH, panelH, VPAD } from './layout.ts';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const PAD = 46;
const CONTROL_LINE_H = 18;
const CONTROL_USE_H = 14;
const CONTROL_GAP = 4;
const CONTROL_TITLE_FONT = `bold 13px ${FONT}`;
const CONTROL_KEY_FONT = `bold 13.5px ${FONT}`;
const CONTROL_USE_FONT = `13px ${FONT}`;
const CONTROL_HEAD_H = 62;
const CONTROL_TITLE_Y = 20;
const CONTROL_TITLE_ADV = 22;
const TITLE_SMALL_FS = 26;
const TITLE_BIG_FS = 44;
const TITLE_SMALL_BASE = 26;
const TITLE_BIG_BASE = 44;
const TITLE_SMALL_SPACING = 4;
const TITLE_BIG_SPACING = 10;
const TITLE_BIG_ADV = 70;
const HEADER_ADV = 50;
const CRASH_HEADER_ADV = 40;
const TAG_BASE = 14;
const TAG_ADV = 36;

interface ModeInfo {
  mode: Mode;
  name: string;
  desc: string;
}

const MODES: ModeInfo[] = [
  { mode: 'free', name: 'Free Flight', desc: 'sandbox \u2014 no timer, no penalty' },
  { mode: 'rings', name: 'Ring Challenge', desc: 'collect rings before the clock runs out' },
  { mode: 'landing', name: 'Landing Challenge', desc: 'graded landings, points per landing' },
  { mode: 'xc', name: 'Cross-Country', desc: 'fly checkpoints before time runs out' },
];

function modeUnit(mode: Mode): string {
  return mode === 'rings' ? 'rings' : 'points';
}

function scoreLabel(mode: Mode): string {
  if (mode === 'landing') return 'landing points';
  if (mode === 'xc') return 'checkpoint points';
  return 'rings collected';
}

interface ControlRow {
  action: string;
  use: string;
  keys: KeyAction[];
  kbExtra?: string;
  kbFixed?: string;
  gp: (gl: GamepadLabels) => string;
}

const CONTROLS: ControlRow[] = [
  {
    action: 'Throttle',
    use: 'Set engine power. Controls airspeed, climb rate and descent rate.',
    keys: ['throttleUp', 'throttleDown'],
    gp: (gl) => `${gl.lt} / ${gl.rt}`,
  },
  {
    action: 'Pitch',
    use: 'Raise or lower the nose. Trades altitude for airspeed and back.',
    keys: ['pitchUp', 'pitchDown'],
    gp: () => 'LY stick',
  },
  {
    action: 'Roll',
    use: 'Bank the wings to turn left or right.',
    keys: ['rollLeft', 'rollRight'],
    gp: () => 'LS stick',
  },
  {
    action: 'Rudder',
    use: 'Yaws the nose. Coordinates turns and steers while taxiing.',
    keys: ['rudderLeft', 'rudderRight'],
    gp: () => 'RX stick',
  },
  {
    action: 'Gear',
    use: 'Retract for cruise, extend for landing. Gear adds drag.',
    keys: ['gear'],
    gp: (gl) => gl.a,
  },
  {
    action: 'Flaps',
    use: 'Adds lift and drag for slower takeoff and landing.',
    keys: ['flaps'],
    gp: (gl) => gl.b,
  },
  {
    action: 'Pitch trim',
    use: 'Relieves stick pressure so the plane holds attitude hands-off.',
    keys: ['trimUp', 'trimDown'],
    kbExtra: ' or Shift+\u2191\u2193',
    gp: (gl) => `${gl.lb} / ${gl.rb}`,
  },
  {
    action: 'Trim reset',
    use: 'Returns pitch trim to neutral.',
    keys: ['trimReset'],
    gp: (gl) => gl.x,
  },
  {
    action: 'Wheel brakes',
    use: 'Slows the plane while taxiing or after landing.',
    keys: ['brake'],
    gp: (gl) => gl.y,
  },
  {
    action: 'Camera',
    use: 'Switches between chase and cockpit view.',
    keys: ['view'],
    gp: (gl) => gl.back,
  },
  {
    action: 'Direct-to',
    use: 'Cycles navigation to the next airport.',
    keys: ['directTo'],
    gp: () => 'D-pad L / R',
  },
  {
    action: 'Pause',
    use: 'Opens the pause menu.',
    keys: [],
    kbFixed: 'ESC',
    gp: (gl) => gl.start,
  },
];

interface ControlHelp {
  keys: string;
  action: string;
  use: string;
}

function controlHelp(gp: boolean, map: KeyMap, gl: GamepadLabels): ControlHelp[] {
  return CONTROLS.map((c) => {
    if (!gp) {
      const derived = c.keys
        .flatMap((a) => map[a])
        .map(keyLabel)
        .join(' / ');
      return { keys: c.kbFixed ?? `${derived}${c.kbExtra ?? ''}`, action: c.action, use: c.use };
    }
    return { keys: c.gp(gl), action: c.action, use: c.use };
  });
}

const KEY_NAME: Record<string, string> = {
  ' ': 'Space',
  arrowup: '\u2191',
  arrowdown: '\u2193',
  arrowleft: '\u2190',
  arrowright: '\u2192',
};

function keyLabel(k: string): string {
  const named = KEY_NAME[k];
  if (named) return named;
  return k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1);
}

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
  public mx = -1;
  public my = -1;
  public hoverAny = false;
  public modeOpen = false;
  public modal = false;
  public navActive = false;
  public navFocus = -1;
  public navRects: { x: number; y: number; w: number; h: number }[] = [];
  private clicked = false;

  constructor() {
    window.addEventListener('mousemove', (e) => {
      this.mx = e.clientX;
      this.my = e.clientY;
      this.navActive = false;
    });
    window.addEventListener('click', () => {
      this.clicked = true;
    });
    window.addEventListener(
      'touchstart',
      (e) => {
        const t = e.changedTouches[0];
        if (t) {
          this.mx = t.clientX;
          this.my = t.clientY;
          this.navActive = false;
        }
      },
      { passive: true },
    );
  }

  public takeClick(): boolean {
    if (!this.clicked) return false;
    this.clicked = false;
    return true;
  }

  public clickAt(x: number, y: number): void {
    this.mx = x;
    this.my = y;
    this.clicked = true;
  }

  public peekClick(): boolean {
    return this.clicked;
  }

  public clearClick(): void {
    this.clicked = false;
  }

  public endFrame(): void {
    document.body.style.cursor = this.hoverAny ? 'pointer' : 'default';
    this.hoverAny = false;
    this.modal = false;
    this.clicked = false;
  }
}

function shadowedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  blur: number,
  offY: number,
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = offY;
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

function panel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  crash: boolean,
) {
  shadowedBox(ctx, cx - w / 2, cy - h / 2, w, h, 16, 'rgba(12,18,28,0.78)', 60, 18);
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
  const widths: number[] = [];
  let total = 0;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    widths.push(w);
    total += w + spacing;
  }
  total -= spacing;
  let x = cx - total / 2;
  let i = 0;
  ctx.textAlign = 'left';
  for (const ch of text) {
    ctx.fillText(ch, x, y);
    x += widths[i++] + spacing;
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
  const fs = small ? TITLE_SMALL_FS : TITLE_BIG_FS;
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
  spaced(ctx, text, cx, y, small ? TITLE_SMALL_SPACING : TITLE_BIG_SPACING);
}

function tag(ctx: CanvasRenderingContext2D, text: string, cx: number, y: number) {
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = '#8fb0cc';
  ctx.textBaseline = 'alphabetic';
  spaced(ctx, text, cx, y, 2);
}

function hit(ui: UI, x: number, y: number, w: number, h: number, modalBlocks = true): boolean {
  const idx = ui.navRects.length;
  ui.navRects.push({ x, y, w, h });
  const mouse = ui.mx >= x && ui.mx <= x + w && ui.my >= y && ui.my <= y + h;
  const hov = modalBlocks && ui.modal ? false : ui.navActive ? ui.navFocus === idx : mouse;
  if (hov) ui.hoverAny = true;
  return hov;
}

function buttonFace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  active: boolean,
  accent: boolean,
  h = BH,
) {
  rr(ctx, x, y, BW, h, 9);
  if (active) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#3b92de');
    g.addColorStop(1, '#24689f');
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
  }
  ctx.fill();
  ctx.strokeStyle = accent ? '#4aa3e0' : 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function buttonText(ctx: CanvasRenderingContext2D, cx: number, y: number, label: string, h = BH) {
  ctx.fillStyle = '#eaf4ff';
  ctx.font = `15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, y + h / 2 + 1);
}

function button(
  ctx: CanvasRenderingContext2D,
  ui: UI,
  cx: number,
  y: number,
  label: string,
  h = BH,
): boolean {
  const x = cx - BW / 2;
  // The hit rectangle follows the drawn height, so a menu squeezed to fit a
  // short viewport keeps its clickable areas aligned with what it paints (and
  // the gamepad nav registers the same rect).
  const hov = hit(ui, x, y, BW, h);
  buttonFace(ctx, x, y, hov, hov, h);
  buttonText(ctx, cx, y, label, h);
  return hov && ui.takeClick();
}

interface MenuItem {
  label: string | (() => string);
  onClick: () => void;
  init?: boolean;
}

function buttonList(
  ctx: CanvasRenderingContext2D,
  ui: UI,
  g: Game,
  cx: number,
  y: number,
  items: MenuItem[],
  h = BH,
) {
  for (const it of items) {
    const label = typeof it.label === 'function' ? it.label() : it.label;
    if (button(ctx, ui, cx, y, label, h)) {
      if (it.init) g.audio.init();
      g.audio.click();
      it.onClick();
    }
    y += h + GAP;
  }
}

function menuShell(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  text: string,
  crash: boolean,
  advance: number,
): number {
  panel(ctx, cx, cy, w, h, crash);
  const ty = cy - h / 2 + VPAD;
  title(ctx, text, cx, ty + TITLE_SMALL_BASE, true, crash);
  return ty + advance;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(test).width <= maxWidth) line = test;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function controlsHeight(ctx: CanvasRenderingContext2D, w: number, list: ControlHelp[]): number {
  ctx.font = CONTROL_USE_FONT;
  let useLines = 0;
  for (const c of list) useLines += wrapLines(ctx, c.use, w - 36).length;
  return CONTROL_HEAD_H + list.length * (CONTROL_LINE_H + CONTROL_GAP) + useLines * CONTROL_USE_H;
}

function controlsBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  list: ControlHelp[],
) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  let ty = y + CONTROL_TITLE_Y;
  ctx.font = CONTROL_TITLE_FONT;
  ctx.fillStyle = '#8fb0cc';
  ctx.fillText('CONTROLS', x + 18, ty);
  ty += CONTROL_TITLE_ADV;
  for (const c of list) {
    ctx.font = CONTROL_KEY_FONT;
    ctx.fillStyle = '#ffd97a';
    ctx.fillText(c.keys, x + 18, ty);
    const kw = ctx.measureText(c.keys).width;
    ctx.fillStyle = '#eaf4ff';
    ctx.fillText(` ${c.action}`, x + 18 + kw, ty);
    ty += CONTROL_LINE_H;
    ctx.font = CONTROL_USE_FONT;
    ctx.fillStyle = '#9db6cc';
    for (const line of wrapLines(ctx, c.use, w - 36)) {
      ctx.fillText(line, x + 18, ty);
      ty += CONTROL_USE_H;
    }
    ty += CONTROL_GAP;
  }
}

function controlsPanel(ctx: CanvasRenderingContext2D, W: number, H: number, g: Game) {
  const list = controlHelp(g.gpActive, g.keymap, GP_LABELS[g.gpType]);
  const menuHalf = (BW + PAD * 2) / 2 + 24;
  const maxW = Math.min(460, W - 48, W / 2 - menuHalf);
  if (maxW < 240) return;
  const w = maxW;
  const h = controlsHeight(ctx, w, list);
  if (h > H - 48) return;
  const x = W - 24 - w;
  const y = Math.max(24, (H - h) / 2);
  controlsBox(ctx, x, y, w, h, list);
}

function optionRects(toggleY: number, count: number, H: number) {
  const step = BH + 6;
  const below = toggleY + count * step <= H - 24;
  let start = below ? toggleY + step : toggleY - count * step;
  // A short window fits the list on neither side of the toggle, and the upward
  // placement then runs off the top edge: those options were drawn outside the
  // canvas and could never be clicked. Clamp the list into the canvas instead.
  const min = 24;
  const max = H - 24 - count * step;
  start = max >= min ? Math.min(Math.max(start, min), max) : min;
  return { start, step };
}

function drawDropdownToggle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  label: string,
  open: boolean,
  hov: boolean,
) {
  const x = cx - BW / 2;
  buttonFace(ctx, x, y, hov || open, open);
  ctx.fillStyle = '#eaf4ff';
  ctx.font = `15px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 16, y + BH / 2 + 1);
  ctx.beginPath();
  if (open) {
    ctx.moveTo(x + BW - 22, y + BH / 2 + 4);
    ctx.lineTo(x + BW - 14, y + BH / 2 + 4);
    ctx.lineTo(x + BW - 18, y + BH / 2 - 5);
  } else {
    ctx.moveTo(x + BW - 22, y + BH / 2 - 4);
    ctx.lineTo(x + BW - 14, y + BH / 2 - 4);
    ctx.lineTo(x + BW - 18, y + BH / 2 + 5);
  }
  ctx.closePath();
  ctx.fillStyle = '#b9cfe4';
  ctx.fill();
}

function drawDropdownOptions(
  ctx: CanvasRenderingContext2D,
  cx: number,
  rects: { start: number; step: number },
  options: ModeInfo[],
  selected: Mode,
  hovs: boolean[],
) {
  const x = cx - BW / 2;
  const listH = options.length * rects.step - 6;
  shadowedBox(ctx, x - 4, rects.start - 4, BW + 8, listH + 8, 10, 'rgba(12,18,28,0.98)', 28, 10);
  rr(ctx, x - 4, rects.start - 4, BW + 8, listH + 8, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let oy = rects.start;
  let i = 0;
  for (const o of options) {
    const hov = hovs[i++];
    rr(ctx, x, oy, BW, BH, 8);
    ctx.fillStyle =
      o.mode === selected
        ? 'rgba(47,128,200,0.55)'
        : hov
          ? 'rgba(47,128,200,0.45)'
          : 'rgba(12,18,28,0.98)';
    ctx.fill();
    if (o.mode === selected) {
      ctx.strokeStyle = '#4aa3e0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = '#eaf4ff';
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${o.mode === selected ? '\u25b8 ' : ''}${o.name}`, x + 16, oy + BH / 2 + 1);
    oy += rects.step;
  }
}

function mainMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = Math.min(BW + PAD * 2, W - 40);
  const cx = W / 2;
  const cy = H / 2;
  const panelHeight = VPAD + TITLE_BIG_ADV + TAG_ADV + BH + TAG_ADV + (3 * BH + 2 * GAP) + VPAD;
  const wasOpen = ui.modeOpen;
  panel(ctx, cx, cy, w, panelHeight, false);
  let y = cy - panelHeight / 2 + VPAD;
  title(ctx, 'SKYDRIFT', cx, y + TITLE_BIG_BASE, false, false);
  y += TITLE_BIG_ADV;
  if (g.mode !== 'free') {
    tag(ctx, `best: ${g.loadBest(g.mode)} ${modeUnit(g.mode)}`, cx, y + TAG_BASE);
  } else tag(ctx, 'sandbox \u2014 no score', cx, y + TAG_BASE);
  y += TAG_ADV;

  const toggleY = y;
  const toggleX = cx - BW / 2;
  const toggleHov = hit(ui, toggleX, toggleY, BW, BH);
  const selectedMode = MODES.find((mm) => mm.mode === g.mode);
  drawDropdownToggle(
    ctx,
    cx,
    toggleY,
    selectedMode ? selectedMode.name : 'Select mode',
    wasOpen,
    toggleHov,
  );

  let picked: Mode | undefined;
  const optHovs: boolean[] = [];
  const rects = optionRects(toggleY, MODES.length, H);
  if (wasOpen) {
    ui.modal = true;
    if (toggleHov && ui.takeClick()) {
      ui.modeOpen = false;
    } else {
      let oy = rects.start;
      let overRect = false;
      for (const m of MODES) {
        const ohov = hit(ui, toggleX, oy, BW, BH, false);
        optHovs.push(ohov);
        if (ohov) {
          overRect = true;
          if (ui.takeClick()) {
            picked = m.mode;
            ui.modeOpen = false;
          }
        }
        oy += rects.step;
      }
      if (!overRect && ui.peekClick()) {
        ui.modeOpen = false;
        ui.clearClick();
      }
    }
  } else if (toggleHov && ui.takeClick()) {
    ui.modeOpen = true;
  }

  if (picked) {
    g.audio.click();
    g.setMode(picked);
  }

  y += BH + GAP;
  const desc = MODES.find((mm) => mm.mode === g.mode);
  tag(ctx, desc ? desc.desc : '', cx, y + TAG_BASE);
  y += TAG_ADV;
  buttonList(ctx, ui, g, cx, y, [
    { label: 'Start Flight', init: true, onClick: () => g.startFlight() },
    { label: 'Watch Demo', init: true, onClick: () => g.startDemo() },
    { label: 'Settings', onClick: () => g.openSettings() },
  ]);
  ui.modal = false;
  if (ui.modeOpen) drawDropdownOptions(ctx, cx, rects, MODES, g.mode, optHovs);
}

function pauseMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = Math.min(BW + PAD * 2, W - 40);
  const cx = W / 2;
  const items: MenuItem[] = [
    { label: 'Resume', onClick: () => g.resume() },
    { label: 'Restart Flight', onClick: () => g.restart() },
    { label: 'Settings', onClick: () => g.openSettings() },
    { label: 'Main Menu', onClick: () => g.toMenu() },
  ];
  const bh = buttonH(items.length, 0, H);
  const h = panelH(items.length, 0, bh);
  const y = menuShell(ctx, cx, H / 2, w, h, 'Paused', false, HEADER_ADV);
  buttonList(ctx, ui, g, cx, y, items, bh);
}

function settingsMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = BW + PAD * 2;
  const cx = W / 2;
  const items: MenuItem[] = [
    {
      label: () => `Turbulence: ${g.turbulence ? 'On' : 'Off'}`,
      onClick: () => g.toggleTurbulence(),
    },
    {
      label: () => `Units: ${g.units === 'm' ? 'Meters' : 'Feet'}`,
      onClick: () => g.toggleUnits(),
    },
    {
      label: () => `Invert Y: ${g.invertY ? 'On' : 'Off'}`,
      onClick: () => g.toggleInvertY(),
    },
    {
      label: () => `Stability Assist: ${g.assistOn ? 'On' : 'Off'}`,
      onClick: () => g.toggleAssist(),
    },
    {
      label: () => `Sound: ${g.audio.muted ? 'Off' : 'On'}`,
      onClick: () => g.toggleMute(),
    },
    { label: () => `Time of Day: ${TOD_NAMES[g.tod]}`, onClick: () => g.cycleTod() },
    { label: () => `Visibility: ${VIS_NAMES[g.vis]}`, onClick: () => g.cycleVis() },
    { label: () => `Draw Distance: ${g.drawDist}x`, onClick: () => g.cycleDrawDist() },
    {
      label: () => `Terrain LOD: ${g.lodOn ? 'On' : 'Off'}`,
      onClick: () => g.toggleLod(),
    },
    {
      label: () => `Water: ${g.waterHi ? 'High' : 'Low'}`,
      onClick: () => g.toggleWaterQuality(),
    },
    { label: () => `Fuel: ${g.fuelOn ? 'On' : 'Off'}`, onClick: () => g.toggleFuel() },
    {
      label: () => `Compass: ${g.compassRotate ? 'Heading-up' : 'North-up'}`,
      onClick: () => g.toggleCompass(),
    },
    {
      label: () => `Render Stats: ${g.showStats ? 'On' : 'Off'}`,
      onClick: () => g.toggleStats(),
    },
    { label: 'Key Bindings', onClick: () => g.openBinds() },
    { label: 'Back', onClick: () => g.closeSettings() },
  ];
  const bh = buttonH(items.length, 0, H);
  const h = panelH(items.length, 0, bh);
  const y = menuShell(ctx, cx, H / 2, w, h, 'Settings', false, HEADER_ADV);
  buttonList(ctx, ui, g, cx, y, items, bh);
}

function bindsMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = BW + PAD * 2;
  const cx = W / 2;
  // Sixteen key rows plus two buttons: fit the rows to the viewport first,
  // then the buttons around what is left, so Back stays on screen.
  const gaps = 3 * GAP;
  const rowH = keyRowH(KEY_ACTIONS.length, gaps + 2 * BH, H);
  const bh = buttonH(2, KEY_ACTIONS.length * rowH + gaps, H);
  const h = panelH(2, KEY_ACTIONS.length * rowH + gaps, bh);
  let y = menuShell(ctx, cx, H / 2, w, h, 'Key Bindings', false, HEADER_ADV);
  const rx = cx - w / 2 + PAD;
  const rw = w - PAD * 2;
  for (const a of KEY_ACTIONS) {
    const hov = hit(ui, rx, y, rw, rowH - 4);
    if (hov || g.bindAction === a) {
      ctx.fillStyle = g.bindAction === a ? 'rgba(255,210,77,0.12)' : 'rgba(47,128,200,0.4)';
      rr(ctx, rx, y, rw, rowH - 4, 6);
      ctx.fill();
    }
    ctx.textBaseline = 'alphabetic';
    ctx.font = `13.5px ${FONT}`;
    ctx.textAlign = 'left';
    const ty = y + Math.round(rowH * 0.633);
    ctx.fillStyle = g.bindAction === a ? '#ffd24d' : 'rgba(220,235,250,0.85)';
    ctx.fillText(KEY_LABELS[a], rx + 12, ty);
    ctx.textAlign = 'right';
    if (g.bindAction === a) {
      ctx.fillStyle = '#ffd24d';
      ctx.fillText('press a key\u2026 (Esc cancel)', rx + rw - 12, ty);
    } else {
      ctx.fillStyle = 'rgba(143,176,204,0.95)';
      ctx.fillText(g.keymap[a].map(keyLabel).join(' / '), rx + rw - 12, ty);
    }
    if (hov && ui.takeClick()) {
      g.audio.click();
      g.bindAction = g.bindAction === a ? null : a;
    }
    y += rowH;
  }
  y += GAP;
  buttonList(
    ctx,
    ui,
    g,
    cx,
    y,
    [
      { label: 'Reset to Defaults', onClick: () => g.resetKeymap() },
      { label: 'Back', onClick: () => g.closeBinds() },
    ],
    bh,
  );
}

function crashMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const over = g.over;
  const w = BW + PAD * 2;
  const cx = W / 2;
  const bh = buttonH(2, TAG_ADV, H);
  const h = panelH(2, TAG_ADV, bh);
  let y = menuShell(ctx, cx, H / 2, w, h, over ? 'Time Up' : 'Crashed', !over, CRASH_HEADER_ADV);
  const label = scoreLabel(g.mode);
  tag(
    ctx,
    g.newBest
      ? `${label}: ${g.score}  \u2014  NEW BEST!`
      : `${label}: ${g.score}  (best: ${g.best})`,
    cx,
    y + TAG_BASE,
  );
  y += TAG_ADV;
  buttonList(
    ctx,
    ui,
    g,
    cx,
    y,
    [
      { label: 'Restart', onClick: () => g.restart() },
      { label: 'Main Menu', onClick: () => g.toMenu() },
    ],
    bh,
  );
}

export function drawMenus(ctx: CanvasRenderingContext2D, W: number, H: number, g: Game) {
  if (g.settingsOpen || g.state !== 'menu') g.ui.modeOpen = false;
  if (!g.settingsOpen && g.state === 'playing' && !g.crashed && !g.over) return;
  if (g.state === 'demo' && !g.settingsOpen) {
    const dm = MODES.find((mm) => mm.mode === g.demoMode);
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = 'rgba(143,176,204,0.75)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`attract \u2014 ${dm ? dm.name : ''}   ESC \u2014 back to menu`, W / 2, H - 24);
    return;
  }
  ctx.fillStyle = 'rgba(8,12,20,0.35)';
  ctx.fillRect(0, 0, W, H);
  g.ui.navRects = [];
  if (g.state === 'menu' || g.state === 'paused') {
    controlsPanel(ctx, W, H, g);
  }
  if (g.settingsOpen && g.bindsOpen) bindsMenu(ctx, g.ui, g, W, H);
  else if (g.settingsOpen) settingsMenu(ctx, g.ui, g, W, H);
  else if (g.crashed || g.over) crashMenu(ctx, g.ui, g, W, H);
  else if (g.state === 'paused') pauseMenu(ctx, g.ui, g, W, H);
  else mainMenu(ctx, g.ui, g, W, H);
  if (g.ui.navFocus >= g.ui.navRects.length) g.ui.navFocus = -1;
  if (g.ui.navActive && g.ui.navFocus < 0 && g.ui.navRects.length > 0) g.ui.navFocus = 0;
}
