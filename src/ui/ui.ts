import { type GamepadLabels, GP_LABELS } from '../core/input.ts';
import { KEY_ACTIONS, KEY_LABELS } from '../core/keymap.ts';
import type { Mode } from '../core/types.ts';
import type { Game } from '../game.ts';
import { TOD_NAMES, VIS_NAMES } from '../render/env.ts';

const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
const BW = 280;
const BH = 42;
const GAP = 10;
const PAD = 46;
const VPAD = 38;
const CONTROL_LINE_H = 18;
const CONTROL_USE_H = 14;
const CONTROL_GAP = 4;
const CONTROL_TITLE_FONT = `bold 13px ${FONT}`;
const CONTROL_KEY_FONT = `bold 13.5px ${FONT}`;
const CONTROL_USE_FONT = `13px ${FONT}`;

interface ControlHelp {
  keys: string;
  action: string;
  use: string;
}

function controlHelp(gp: boolean, GL: GamepadLabels): ControlHelp[] {
  if (gp) {
    return [
      {
        keys: `${GL.lt} / ${GL.rt}`,
        action: 'Throttle',
        use: 'Set engine power. Controls airspeed, climb rate and descent rate.',
      },
      {
        keys: 'LY stick',
        action: 'Pitch',
        use: 'Raise or lower the nose. Trades altitude for airspeed and back.',
      },
      {
        keys: 'LS stick',
        action: 'Roll',
        use: 'Bank the wings to turn left or right.',
      },
      {
        keys: 'RX stick',
        action: 'Rudder',
        use: 'Yaws the nose. Coordinates turns and steers while taxiing.',
      },
      {
        keys: GL.a,
        action: 'Gear',
        use: 'Retract for cruise, extend for landing. Gear adds drag.',
      },
      { keys: GL.b, action: 'Flaps', use: 'Adds lift and drag for slower takeoff and landing.' },
      {
        keys: `${GL.lb} / ${GL.rb}`,
        action: 'Pitch trim',
        use: 'Relieves stick pressure so the plane holds attitude hands-off.',
      },
      { keys: GL.x, action: 'Trim reset', use: 'Returns pitch trim to neutral.' },
      {
        keys: GL.y,
        action: 'Wheel brakes',
        use: 'Slows the plane while taxiing or after landing.',
      },
      { keys: GL.back, action: 'Camera', use: 'Switches between chase and cockpit view.' },
      {
        keys: 'D-pad L / R',
        action: 'Direct-to',
        use: 'Cycles navigation to the next airport.',
      },
      { keys: GL.start, action: 'Pause', use: 'Opens the pause menu.' },
      { keys: '\u2014', action: 'Restart', use: 'Mouse/touch only: restarts the current flight.' },
    ];
  }
  return [
    {
      keys: 'W / S',
      action: 'Throttle',
      use: 'Set engine power. Controls airspeed, climb rate and descent rate.',
    },
    {
      keys: '\u2191 / \u2193',
      action: 'Pitch',
      use: 'Raise or lower the nose. Trades altitude for airspeed and back.',
    },
    {
      keys: '\u2190 / \u2192',
      action: 'Roll',
      use: 'Bank the wings to turn left or right.',
    },
    {
      keys: 'A / D',
      action: 'Rudder',
      use: 'Yaws the nose. Coordinates turns and steers while taxiing.',
    },
    { keys: 'G', action: 'Gear', use: 'Retract for cruise, extend for landing. Gear adds drag.' },
    { keys: 'F', action: 'Flaps', use: 'Adds lift and drag for slower takeoff and landing.' },
    {
      keys: ', / . or Shift+\u2191\u2193',
      action: 'Pitch trim',
      use: 'Relieves stick pressure so the plane holds attitude hands-off.',
    },
    { keys: 'T', action: 'Trim reset', use: 'Returns pitch trim to neutral.' },
    {
      keys: 'B / Space',
      action: 'Wheel brakes',
      use: 'Slows the plane while taxiing or after landing.',
    },
    { keys: 'C', action: 'Camera', use: 'Switches between chase and cockpit view.' },
    { keys: 'Tab', action: 'Direct-to', use: 'Cycles navigation to the next airport.' },
    { keys: 'ESC', action: 'Pause', use: 'Opens the pause menu.' },
    { keys: 'R', action: 'Restart', use: 'Restarts the current flight.' },
  ];
}

const MODES: [Mode, string, string][] = [
  ['free', 'Free Flight', 'sandbox \u2014 no timer, no penalty'],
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
): boolean {
  const x = cx - BW / 2;
  const idx = ui.navRects.length;
  ui.navRects.push({ x, y, w: BW, h: BH });
  const mouseHov = ui.mx >= x && ui.mx <= x + BW && ui.my >= y && ui.my <= y + BH;
  const hov = !ui.modal && (ui.navActive ? ui.navFocus === idx : mouseHov);
  if (hov) ui.hoverAny = true;
  rr(ctx, x, y, BW, BH, 9);
  if (hov) {
    const g = ctx.createLinearGradient(0, y, 0, y + BH);
    g.addColorStop(0, '#3b92de');
    g.addColorStop(1, '#24689f');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#4aa3e0';
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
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
  return 62 + list.length * (CONTROL_LINE_H + CONTROL_GAP) + useLines * CONTROL_USE_H;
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
  let ty = y + 20;
  ctx.font = CONTROL_TITLE_FONT;
  ctx.fillStyle = '#8fb0cc';
  ctx.fillText('CONTROLS', x + 18, ty);
  ty += 22;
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
  const list = controlHelp(g.gpActive, GP_LABELS[g.gpType]);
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
  return { start: below ? toggleY + step : toggleY - count * step, step };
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
  rr(ctx, x, y, BW, BH, 9);
  if (hov || open) {
    const g = ctx.createLinearGradient(0, y, 0, y + BH);
    g.addColorStop(0, '#3b92de');
    g.addColorStop(1, '#24689f');
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
  }
  ctx.fill();
  ctx.strokeStyle = open ? '#4aa3e0' : 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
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
  toggleY: number,
  options: [Mode, string, string][],
  selected: Mode,
  H: number,
  hovs: boolean[],
) {
  const x = cx - BW / 2;
  const rects = optionRects(toggleY, options.length, H);
  const listH = options.length * rects.step - 6;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  rr(ctx, x - 4, rects.start - 4, BW + 8, listH + 8, 10);
  ctx.fillStyle = 'rgba(12,18,28,0.98)';
  ctx.fill();
  ctx.restore();
  rr(ctx, x - 4, rects.start - 4, BW + 8, listH + 8, 10);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let oy = rects.start;
  let i = 0;
  for (const [m, name] of options) {
    const hov = hovs[i++];
    rr(ctx, x, oy, BW, BH, 8);
    ctx.fillStyle =
      m === selected
        ? 'rgba(47,128,200,0.55)'
        : hov
          ? 'rgba(47,128,200,0.45)'
          : 'rgba(12,18,28,0.98)';
    ctx.fill();
    if (m === selected) {
      ctx.strokeStyle = '#4aa3e0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = '#eaf4ff';
    ctx.font = `15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${m === selected ? '\u25b8 ' : ''}${name}`, x + 16, oy + BH / 2 + 1);
    oy += rects.step;
  }
}

function mainMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = Math.min(BW + PAD * 2, W - 40);
  const cx = W / 2;
  const cy = H / 2;
  const panelH = VPAD + 70 + 36 + BH + 36 + (3 * BH + 2 * GAP) + VPAD;
  const wasOpen = ui.modeOpen;
  panel(ctx, cx, cy, w, panelH, false);
  let y = cy - panelH / 2 + VPAD;
  title(ctx, 'SKYDRIFT', cx, y + 44, false, false);
  y += 70;
  if (g.mode !== 'free') {
    const unit = g.mode === 'rings' ? 'rings' : 'points';
    tag(ctx, `best: ${g.loadBest(g.mode)} ${unit}`, cx, y + 14);
  } else tag(ctx, 'sandbox \u2014 no score', cx, y + 14);
  y += 36;

  const toggleY = y;
  const toggleX = cx - BW / 2;
  const toggleIdx = ui.navRects.length;
  ui.navRects.push({ x: toggleX, y: toggleY, w: BW, h: BH });
  const toggleMouse =
    ui.mx >= toggleX && ui.mx <= toggleX + BW && ui.my >= toggleY && ui.my <= toggleY + BH;
  const toggleHov = !ui.modal && (ui.navActive ? ui.navFocus === toggleIdx : toggleMouse);
  if (toggleHov) ui.hoverAny = true;
  const selectedMode = MODES.find((mm) => mm[0] === g.mode);
  drawDropdownToggle(
    ctx,
    cx,
    toggleY,
    selectedMode ? selectedMode[1] : 'Select mode',
    wasOpen,
    toggleHov,
  );

  let picked: Mode | undefined;
  const optHovs: boolean[] = [];
  if (wasOpen) {
    ui.modal = true;
    if (toggleHov && ui.takeClick()) {
      ui.modeOpen = false;
    } else {
      const rects = optionRects(toggleY, MODES.length, H);
      let oy = rects.start;
      let hit = false;
      for (const [m] of MODES) {
        const oIdx = ui.navRects.length;
        ui.navRects.push({ x: toggleX, y: oy, w: BW, h: BH });
        const oMouse = ui.mx >= toggleX && ui.mx <= toggleX + BW && ui.my >= oy && ui.my <= oy + BH;
        const ohov = ui.navActive ? ui.navFocus === oIdx : oMouse;
        optHovs.push(ohov);
        if (ohov) {
          ui.hoverAny = true;
          hit = true;
        }
        if (ohov && ui.takeClick()) {
          picked = m;
          ui.modeOpen = false;
          hit = true;
        }
        oy += rects.step;
      }
      if (!hit && ui.peekClick()) {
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
  const desc = MODES.find((mm) => mm[0] === g.mode);
  tag(ctx, desc ? desc[2] : '', cx, y + 14);
  y += 36;
  if (button(ctx, ui, cx, y, 'Start Flight')) {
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
  ui.modal = false;
  if (ui.modeOpen) drawDropdownOptions(ctx, cx, toggleY, MODES, g.mode, H, optHovs);
}

function pauseMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = Math.min(BW + PAD * 2, W - 40);
  const cx = W / 2;
  const cy = H / 2;
  const panelH = VPAD + 40 + (4 * BH + 3 * GAP) + VPAD;
  panel(ctx, cx, cy, w, panelH, false);
  let y = cy - panelH / 2 + VPAD;
  title(ctx, 'Paused', cx, y + 26, true, false);
  y += 50;
  if (button(ctx, ui, cx, y, 'Resume')) {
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
  const h = VPAD + 40 + (16 * BH + 15 * GAP) + VPAD;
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
  if (button(ctx, ui, cx, y, `Stability Assist: ${g.assistOn ? 'On' : 'Off'}`)) {
    g.audio.click();
    g.toggleAssist();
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
  if (button(ctx, ui, cx, y, `Draw Distance: ${g.drawDist}x`)) {
    g.audio.click();
    g.cycleDrawDist();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Terrain LOD: ${g.lodOn ? 'On' : 'Off'}`)) {
    g.audio.click();
    g.toggleLod();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, `Water: ${g.waterHi ? 'High' : 'Low'}`)) {
    g.audio.click();
    g.toggleWaterQuality();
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
  if (button(ctx, ui, cx, y, 'Key Bindings')) {
    g.audio.click();
    g.openBinds();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Back')) {
    g.audio.click();
    g.closeSettings();
  }
}

function keyLabel(k: string): string {
  if (k === ' ') return 'Space';
  if (k === 'arrowup') return '\u2191';
  if (k === 'arrowdown') return '\u2193';
  if (k === 'arrowleft') return '\u2190';
  if (k === 'arrowright') return '\u2192';
  return k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1);
}

function bindsMenu(ctx: CanvasRenderingContext2D, ui: UI, g: Game, W: number, H: number) {
  const w = BW + PAD * 2;
  const rowH = 30;
  const h = VPAD + 40 + KEY_ACTIONS.length * rowH + GAP + 2 * (BH + GAP) + VPAD;
  const cx = W / 2;
  const cy = H / 2;
  panel(ctx, cx, cy, w, h, false);
  let y = cy - h / 2 + VPAD;
  title(ctx, 'Key Bindings', cx, y + 26, true, false);
  y += 50;
  const rx = cx - w / 2 + PAD;
  const rw = w - PAD * 2;
  for (const a of KEY_ACTIONS) {
    const rIdx = ui.navRects.length;
    ui.navRects.push({ x: rx, y, w: rw, h: rowH - 4 });
    const rMouse = ui.mx >= rx && ui.mx <= rx + rw && ui.my >= y && ui.my <= y + rowH - 4;
    const hov = !ui.modal && (ui.navActive ? ui.navFocus === rIdx : rMouse);
    if (hov) ui.hoverAny = true;
    if (hov || g.bindAction === a) {
      ctx.fillStyle = g.bindAction === a ? 'rgba(255,210,77,0.12)' : 'rgba(47,128,200,0.4)';
      rr(ctx, rx, y, rw, rowH - 4, 6);
      ctx.fill();
    }
    ctx.textBaseline = 'alphabetic';
    ctx.font = `13.5px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = g.bindAction === a ? '#ffd24d' : 'rgba(220,235,250,0.85)';
    ctx.fillText(KEY_LABELS[a], rx + 12, y + 19);
    ctx.textAlign = 'right';
    if (g.bindAction === a) {
      ctx.fillStyle = '#ffd24d';
      ctx.fillText('press a key\u2026 (Esc cancel)', rx + rw - 12, y + 19);
    } else {
      ctx.fillStyle = 'rgba(143,176,204,0.95)';
      ctx.fillText(g.keymap[a].map(keyLabel).join(' / '), rx + rw - 12, y + 19);
    }
    if (hov && ui.takeClick()) {
      g.audio.click();
      g.bindAction = g.bindAction === a ? null : a;
    }
    y += rowH;
  }
  y += GAP;
  if (button(ctx, ui, cx, y, 'Reset to Defaults')) {
    g.audio.click();
    g.resetKeymap();
  }
  y += BH + GAP;
  if (button(ctx, ui, cx, y, 'Back')) {
    g.audio.click();
    g.closeBinds();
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
  if (button(ctx, ui, cx, y, 'Restart')) {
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
  if (g.settingsOpen || g.state !== 'menu') g.ui.modeOpen = false;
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
