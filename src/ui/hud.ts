import { GP_LABELS } from '../core/input.ts';
import { clamp } from '../core/noise.ts';
import type { Ring } from '../core/types.ts';
import { Weather } from '../core/weather.ts';
import type { Game } from '../game.ts';
import { wrapText } from './layout.ts';
import { rr } from './ui.ts';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const fmtK = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`);

export function drawStats(ctx: CanvasRenderingContext2D, game: Game) {
  const f = Math.round(game.fps);
  const r = game.renderer;
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  ctx.font = 'bold 14px Consolas, monospace';
  ctx.fillStyle = f >= 50 ? '#7fff9f' : f >= 30 ? '#ffd24d' : '#ff5555';
  ctx.fillText(`${f} FPS`, r.W - 16, 96);
  ctx.font = '12px Consolas, monospace';
  ctx.fillStyle = 'rgba(215,228,240,0.85)';
  ctx.fillText(
    `verts ${fmtK(r.statVerts)}  tris ${fmtK(Math.round(r.statTris))}  calls ${r.statCalls}`,
    r.W - 16,
    114,
  );
  ctx.fillText(
    `chunks ${r.statChunkRes}  jobs ${r.statChunkQueued}q ${r.statChunkInFlight}if  workers ${r.statWorkers}` +
      (r.statHashFails > 0 ? `  hf ${r.statHashFails}` : ''),
    r.W - 16,
    132,
  );
  ctx.restore();
}

/**
 * The fallback screen: when there is no 3D scene to draw, this HUD canvas is
 * the only surface the player still gets, so the reason has to be legible here
 * rather than in a console nobody reads. The panel is sized from the wrapped
 * line count so a long driver error cannot run off the viewport.
 */
const NOTICE_WRAP = 62;
const NOTICE_LINE_H = 22;

export function drawGlNotice(ctx: CanvasRenderingContext2D, w: number, h: number, msg: string) {
  const lines = wrapText(msg, NOTICE_WRAP);
  const pw = Math.min(w - 40, (NOTICE_WRAP + 6) * 8);
  const ph = lines.length * NOTICE_LINE_H + 52;
  const px = (w - pw) / 2;
  const py = Math.max(20, (h - ph) / 2);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(10, 16, 24, 0.92)';
  rr(ctx, px, py, pw, ph, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,77,0.7)';
  ctx.lineWidth = 2;
  rr(ctx, px, py, pw, ph, 10);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 15px Consolas, monospace';
  ctx.fillStyle = '#ffd24d';
  ctx.fillText('SKYDRIFT CANNOT DRAW', w / 2, py + 24);
  ctx.font = '13px Consolas, monospace';
  ctx.fillStyle = 'rgba(215,228,240,0.92)';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], w / 2, py + 46 + (i + 0.5) * NOTICE_LINE_H);
  }
  ctx.restore();
}

export function drawHUD(ctx: CanvasRenderingContext2D, game: Game) {
  const plane = game.plane;
  const W = game.renderer.W,
    H = game.renderer.H;
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = 'rgba(10, 16, 24, 0.6)';
  rr(ctx, 14, 14, 180, 140, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  rr(ctx, 14, 14, 180, 140, 10);
  ctx.stroke();

  ctx.font = '14px Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7fd4ff';
  ctx.fillText('SPD', 28, 38);
  ctx.fillText('ALT', 28, 60);
  ctx.fillText('HDG', 28, 82);
  ctx.fillText('VSI', 28, 104);
  ctx.fillText('THR', 28, 126);
  ctx.fillStyle = '#eef6ff';
  const metric = game.units === 'm';
  if (metric) {
    ctx.fillText(`${plane.v.toFixed(0).padStart(4)} m/s`, 70, 38);
    ctx.fillText(`${plane.y.toFixed(0).padStart(6)} m`, 70, 60);
  } else {
    ctx.fillText(`${(plane.v * 1.944).toFixed(0).padStart(4)} kt`, 70, 38);
    ctx.fillText(`${(plane.y * 3.281).toFixed(0).padStart(6)} ft`, 70, 60);
  }
  const hdg = ((((plane.yaw * 180) / Math.PI) % 360) + 360) % 360;
  ctx.fillText(`${hdg.toFixed(0).padStart(3)}° ${COMPASS[Math.round(hdg / 45) % 8]}`, 70, 82);
  const vsi = game.vsi || 0;
  ctx.fillStyle = Math.abs(vsi) > 500 ? '#ffb040' : '#eef6ff';
  if (metric) {
    const mps = vsi / 196.85;
    ctx.fillText(`${(mps >= 0 ? '+' : '') + mps.toFixed(1).padStart(6)} m/s`, 70, 104);
  } else {
    ctx.fillText(`${(vsi >= 0 ? '+' : '') + vsi.toFixed(0).padStart(6)} fpm`, 70, 104);
  }
  ctx.fillStyle = '#39434f';
  ctx.fillRect(70, 118, 108, 8);
  ctx.fillStyle = '#7fd4ff';
  ctx.fillRect(70, 118, 108 * plane.throttle, 8);
  const g = plane.gLoad || 0;
  ctx.textAlign = 'right';
  ctx.fillStyle = g > 3 || g < 0 ? '#ff5555' : g > 2 ? '#ffb040' : '#eef6ff';
  ctx.fillText(`${g.toFixed(1)}G`, 186, 112);
  ctx.textAlign = 'left';
  if (game.fuelOn) {
    const fp = game.fuel.percent();
    ctx.fillStyle = '#7fd4ff';
    ctx.font = '14px Consolas, monospace';
    ctx.fillText('FUEL', 28, 148);
    ctx.fillStyle = '#39434f';
    ctx.fillRect(70, 140, 108, 8);
    ctx.fillStyle = fp > 0.5 ? '#7fff9f' : fp > 0.25 ? '#ffd24d' : '#ff5555';
    ctx.fillRect(70, 140, 108 * fp, 8);
  }

  const gearMoving = Math.abs(plane.gear - plane.gearCmd) > 0.05;
  const gearText = gearMoving
    ? plane.gearCmd === 0
      ? 'RAISING'
      : 'LOWERING'
    : plane.gearCmd === 0
      ? 'UP'
      : 'DOWN';
  const gearColor = gearMoving ? '#ffd24d' : plane.gearCmd === 0 ? '#7fd4ff' : '#7fff9f';
  const flapColor =
    plane.flapDetent === 0 ? '#7fd4ff' : plane.flapDetent === 1 ? '#ffd24d' : '#7fff9f';
  const trimDeg = (plane.trim * 180) / Math.PI;
  const trimColor = Math.abs(plane.trim) > 0.02 ? '#ffd24d' : '#7fd4ff';
  const pitchDeg = (plane.pitch * 180) / Math.PI;
  const rollDeg = (plane.roll * 180) / Math.PI;
  const brake = game.keymap.brake.some((k) => !!game.input.keys[k]) || !!game.gpState?.brake;
  const gp = game.gpActive;
  const GL = GP_LABELS[game.gpType];
  const direct =
    game.directTo != null ? (game.terrain.airports[game.directTo]?.code ?? 'NONE') : 'NONE';
  const rows: { label: string; key: string; value: string; color?: string | undefined }[] = [
    {
      label: 'THR',
      key: gp ? `${GL.lt}/${GL.rt}` : 'W/S',
      value: `${Math.round(plane.throttle * 100)}%`,
    },
    {
      label: 'PITCH',
      key: gp ? 'LY' : '\u2191/\u2193',
      value: `${pitchDeg >= 0 ? '+' : ''}${pitchDeg.toFixed(1)}\u00b0`,
    },
    {
      label: 'ROLL',
      key: gp ? 'LS' : '\u2190/\u2192',
      value: `${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}\u00b0`,
    },
    { label: 'RUDD', key: gp ? 'RX' : 'A/D', value: plane.rud.toFixed(2) },
    { label: 'GEAR', key: gp ? GL.a : 'G', value: gearText, color: gearColor },
    { label: 'FLAP', key: gp ? GL.b : 'F', value: String(plane.flapDetent), color: flapColor },
    {
      label: 'TRIM',
      key: gp ? `${GL.lb}/${GL.rb}` : ',/. T',
      value: `${trimDeg >= 0 ? '+' : ''}${trimDeg.toFixed(1)}\u00b0`,
      color: trimColor,
    },
    {
      label: 'BRK',
      key: gp ? GL.y : 'B/SPC',
      value: brake ? 'ON' : 'OFF',
      color: brake ? '#7fff9f' : undefined,
    },
    {
      label: 'CAM',
      key: gp ? GL.back : 'C',
      value: game.renderer.viewMode === 'cockpit' ? 'COCKPIT' : 'CHASE',
    },
    { label: 'NAV', key: gp ? 'DPAD' : 'TAB', value: direct },
  ];
  const panelY = 162;
  const panelH = 34 + rows.length * 16;
  ctx.fillStyle = 'rgba(10, 16, 24, 0.6)';
  rr(ctx, 14, panelY, 180, panelH, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  rr(ctx, 14, panelY, 180, panelH, 10);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'bold 11px Consolas, monospace';
  ctx.fillStyle = '#7fd4ff';
  ctx.fillText('CONTROLS', 28, panelY + 18);
  let ry = panelY + 34;
  for (const row of rows) {
    ctx.font = '11px Consolas, monospace';
    ctx.fillStyle = '#7fd4ff';
    ctx.fillText(row.label, 28, ry);
    ctx.fillStyle = '#8fb0cc';
    ctx.fillText(row.key, 70, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = row.color ?? '#eef6ff';
    ctx.fillText(row.value, 186, ry);
    ctx.textAlign = 'left';
    ry += 16;
  }

  if (game.nav) {
    const nv = game.nav;
    const navY = panelY + panelH + 8;
    ctx.fillStyle = 'rgba(10, 16, 24, 0.6)';
    rr(ctx, 14, navY, 180, 136, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    rr(ctx, 14, navY, 180, 136, 10);
    ctx.stroke();
    ctx.font = '14px Consolas, monospace';
    ctx.fillStyle = '#7fd4ff';
    ctx.fillText('NAV', 28, navY + 22);
    ctx.fillStyle = '#eef6ff';
    ctx.fillText(nv.code, 60, navY + 22);
    ctx.font = '12px Consolas, monospace';
    ctx.fillStyle = '#7fd4ff';
    ctx.fillText('DME', 28, navY + 42);
    ctx.fillText('OBS', 28, navY + 60);
    ctx.fillStyle = '#eef6ff';
    ctx.fillText(
      metric ? `${(nv.dist / 1000).toFixed(1)} km` : `${(nv.dist / 1852).toFixed(1)} NM`,
      70,
      navY + 42,
    );
    const obsDeg = ((((nv.obs * 180) / Math.PI) % 360) + 360) % 360;
    ctx.fillText(`${obsDeg.toFixed(0).padStart(3)}° ${nv.toFrom ? 'TO' : 'FRM'}`, 70, navY + 60);
    ctx.fillStyle = '#39434f';
    ctx.fillRect(28, navY + 70, 152, 6);
    ctx.fillStyle = '#7fff9f';
    ctx.fillRect(28 + 76 + nv.cdi * 72 - 2, navY + 67, 4, 12);
    if (nv.onIls) {
      ctx.fillStyle = '#ffd24d';
      ctx.font = '11px Consolas, monospace';
      ctx.fillText('ILS', 28, navY + 100);
      ctx.fillStyle = '#39434f';
      ctx.fillRect(64, navY + 90, 60, 5);
      ctx.fillStyle = '#ffd24d';
      ctx.fillRect(64 + 30 + nv.loc * 28 - 2, navY + 88, 4, 9);
      ctx.fillStyle = '#39434f';
      ctx.fillRect(140, navY + 78, 5, 26);
      ctx.fillStyle = '#ffd24d';
      ctx.fillRect(138, navY + 78 + 13 - nv.gs * 12 - 2, 9, 4);
    }
    const wth = game.world.weather;
    const fromDeg = (((((wth.windDir + Math.PI) * 180) / Math.PI) % 360) + 360) % 360;
    ctx.fillStyle = '#7fd4ff';
    ctx.font = '12px Consolas, monospace';
    ctx.fillText('WIND', 28, navY + 116);
    ctx.fillStyle = '#eef6ff';
    ctx.fillText(
      `${fromDeg.toFixed(0).padStart(3)}° ` +
        (metric ? `${wth.windSpd.toFixed(0)} m/s` : `${(wth.windSpd * 1.944).toFixed(0)} kt`),
      70,
      navY + 116,
    );
  }

  ctx.textAlign = 'right';
  ctx.font = 'bold 20px Consolas, monospace';
  ctx.fillStyle = '#ffd24d';
  if (game.mode === 'rings') {
    ctx.fillText(`RINGS ${game.score}`, W - 16, 34);
    if (game.combo >= 2) {
      ctx.font = 'bold 15px Consolas, monospace';
      ctx.fillStyle = '#7fff9f';
      ctx.fillText(`COMBO x${game.combo}`, W - 16, 56);
    }
  } else if (game.mode === 'landing' || game.mode === 'xc') {
    ctx.fillText(`POINTS ${game.score}`, W - 16, 34);
  }
  if (game.mode === 'rings' || game.mode === 'xc') {
    const s = Math.max(0, Math.ceil(game.clock));
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px Consolas, monospace';
    ctx.fillStyle = game.clock < 15 ? '#ff6a6a' : '#eef6ff';
    ctx.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, W / 2, 34);
  }

  const rad = 64;
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.save();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(plane.roll);
  const off = plane.pitch * 68;
  ctx.fillStyle = '#6db3e8';
  ctx.fillRect(-rad * 2, -rad * 2 + off, rad * 4, rad * 2);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-rad * 2, off, rad * 4, rad * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-rad * 2, off);
  ctx.lineTo(rad * 2, off);
  ctx.stroke();
  ctx.font = '10px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (const d of [-20, -10, 10, 20]) {
    const y = off - ((d * Math.PI) / 180) * 68;
    ctx.beginPath();
    ctx.moveTo(-14, y);
    ctx.lineTo(14, y);
    ctx.stroke();
    ctx.fillText(String(Math.abs(d)), 26, y + 3);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(plane.roll);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = ((d - 90) * Math.PI) / 180;
    const len = d === 0 ? 8 : 5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    ctx.lineTo(Math.cos(a) * (rad + len), Math.sin(a) * (rad + len));
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  ctx.strokeStyle = '#7fff9f';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 24, H / 2);
  ctx.lineTo(W / 2 - 10, H / 2);
  ctx.moveTo(W / 2 + 10, H / 2);
  ctx.lineTo(W / 2 + 24, H / 2);
  ctx.moveTo(W / 2, H / 2 - 7);
  ctx.lineTo(W / 2, H / 2 + 7);
  ctx.stroke();
  ctx.lineWidth = 1;

  if (W >= 640) {
    const gx = W / 2 + rad + 46;
    const gy = H / 2 - 40;
    const gr = 26;
    const gAng = (g: number) => -0.75 * Math.PI + (clamp(g, 0, 4) / 4) * 1.5 * Math.PI;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, gAng(0), gAng(4));
    ctx.stroke();
    for (let g = 0; g <= 4; g++) {
      const a = gAng(g);
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * (gr - 4), gy + Math.sin(a) * (gr - 4));
      ctx.lineTo(gx + Math.cos(a) * gr, gy + Math.sin(a) * gr);
      ctx.stroke();
    }
    const pa = gAng(plane.peakG);
    ctx.strokeStyle = '#ffb040';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(pa) * (gr - 6), gy + Math.sin(pa) * (gr - 6));
    ctx.stroke();
    const ca = gAng(plane.gLoad);
    ctx.strokeStyle = '#eef6ff';
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(ca) * (gr - 3), gy + Math.sin(ca) * (gr - 3));
    ctx.stroke();
    ctx.fillStyle = '#eef6ff';
    ctx.font = 'bold 10px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${plane.gLoad.toFixed(1)}G`, gx, gy + gr + 12);
    ctx.restore();

    const tcx = W / 2 + rad + 46;
    const tcy = H / 2 + 34;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.save();
    ctx.translate(tcx, tcy);
    ctx.rotate(clamp(plane.roll, -0.9, 0.9));
    ctx.strokeStyle = '#eef6ff';
    ctx.fillStyle = '#eef6ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(16, 0);
    ctx.moveTo(0, -11);
    ctx.lineTo(0, 9);
    ctx.moveTo(-6, 9);
    ctx.lineTo(6, 9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -11, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tcx - 24, tcy);
    ctx.lineTo(tcx - 18, tcy);
    ctx.moveTo(tcx + 18, tcy);
    ctx.lineTo(tcx + 24, tcy);
    ctx.stroke();
    const iy = tcy + 22;
    ctx.beginPath();
    ctx.moveTo(tcx - 22, iy + 3);
    ctx.quadraticCurveTo(tcx, iy - 3, tcx + 22, iy + 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tcx - 7, iy - 4);
    ctx.lineTo(tcx - 7, iy + 4);
    ctx.moveTo(tcx + 7, iy - 4);
    ctx.lineTo(tcx + 7, iy + 4);
    ctx.stroke();
    const off = clamp(plane.beta * 160, -18, 18);
    const t = (off + 22) / 44;
    const by = (1 - t) * (1 - t) * (iy + 3) + 2 * (1 - t) * t * (iy - 3) + t * t * (iy + 3);
    ctx.fillStyle = Math.abs(plane.beta) > 0.1 ? '#ffd24d' : '#eef6ff';
    ctx.beginPath();
    ctx.arc(tcx + off, by, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (W >= 720 && game.nav && game.nav.onIls) {
    const nv = game.nav;
    const ix = W / 2 - rad - 46;
    const iy = H / 2;
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = 'rgba(10,16,24,0.55)';
    rr(ctx, ix - 40, iy - 40, 80, 80, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    rr(ctx, ix - 40, iy - 40, 80, 80, 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(ix - 30, iy);
    ctx.lineTo(ix + 30, iy);
    ctx.moveTo(ix, iy - 30);
    ctx.lineTo(ix, iy + 30);
    ctx.moveTo(ix - 15, iy - 3);
    ctx.lineTo(ix - 15, iy + 3);
    ctx.moveTo(ix + 15, iy - 3);
    ctx.lineTo(ix + 15, iy + 3);
    ctx.moveTo(ix - 3, iy - 15);
    ctx.lineTo(ix + 3, iy - 15);
    ctx.moveTo(ix - 3, iy + 15);
    ctx.lineTo(ix + 3, iy + 15);
    ctx.stroke();
    ctx.strokeStyle = '#ffd24d';
    ctx.lineWidth = 3;
    const lx = ix + clamp(nv.loc, -1, 1) * 28;
    ctx.beginPath();
    ctx.moveTo(lx, iy - 12);
    ctx.lineTo(lx, iy + 12);
    ctx.stroke();
    const gy2 = iy - clamp(nv.gs, -1, 1) * 28;
    ctx.beginPath();
    ctx.moveTo(ix - 12, gy2);
    ctx.lineTo(ix + 12, gy2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = 'rgba(143,176,204,0.9)';
    ctx.font = '9px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LOC', ix - 26, iy - 44);
    ctx.fillText('GS', ix + 26, iy - 44);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.font = 'bold 22px Consolas, monospace';
  if (plane.isStalled() && !game.crashed && !game.landed) {
    ctx.fillStyle = Date.now() % 600 < 300 ? '#ff5555' : '#aa2222';
    ctx.fillText('STALL', W / 2, H / 2 - 92);
  }
  if (game.fuelOn && !game.crashed) {
    if (game.fuel.empty()) {
      ctx.fillStyle = Date.now() % 600 < 300 ? '#ff5555' : '#aa2222';
      ctx.fillText('FLAMEOUT', W / 2, H / 2 - 92);
    } else if (game.fuel.percent() < 0.25) {
      ctx.fillStyle = Date.now() % 800 < 400 ? '#ffb040' : '#8a5a1a';
      ctx.fillText('BINGO FUEL', W / 2, H / 2 + 140);
    }
  }
  if (game.landTimer > 0 && game.lastLanding) {
    const r = game.lastLanding;
    const gc: Record<string, string> = {
      A: '#66ff66',
      B: '#a6e66f',
      C: '#ffd24d',
      D: '#ff9a40',
      E: '#ff6a40',
      F: '#ff4040',
    };
    ctx.fillStyle = gc[r.grade];
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.fillText(`LANDING GRADE ${r.grade}  +${r.pts}`, W / 2, H / 2 - 140);
    ctx.font = '14px Consolas, monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(
      `${r.speed.toFixed(0)} m/s   ${r.sink.toFixed(1)} m/s sink   ${Math.abs(r.offset).toFixed(1)} m off center`,
      W / 2,
      H / 2 - 116,
    );
  }

  const mr = 72,
    mcx = W - mr - 18,
    mcy = H - mr - 18;
  ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
  ctx.beginPath();
  ctx.arc(mcx, mcy, mr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.arc(mcx, mcy, mr, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(mcx, mcy, mr - 1, 0, Math.PI * 2);
  ctx.clip();
  const s = (mr * 2) / 5200;
  ctx.save();
  ctx.translate(mcx, mcy);
  ctx.rotate(game.compassRotate ? -plane.yaw : 0);
  const cellPx = Weather.CELL * s;
  const cellHalf = cellPx / 2;
  for (const c of game.world.cells.values()) {
    const act = Math.max(c.rain, c.storm, c.fog) * 0.7 + c.cloud * 0.3;
    if (act < 0.08) continue;
    const cxm = (c.cx - plane.x) * s;
    const czm = -(c.cz - plane.z) * s;
    if (Math.abs(cxm) > mr + cellHalf || Math.abs(czm) > mr + cellHalf) continue;
    ctx.fillStyle = `rgba(120, 150, 190, ${(0.04 + 0.1 * act).toFixed(3)})`;
    ctx.fillRect(cxm - cellHalf, czm - cellHalf, cellPx, cellPx);
  }
  if (game.fuelOn) {
    const rng = game.fuel.endurance() * Math.max(plane.v, 40) * s;
    if (rng < mr - 2) {
      ctx.strokeStyle = 'rgba(127,212,255,0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, rng, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const cpIdx =
    game.mode === 'xc' && game.terrain.airports.length > 0
      ? game.xcLeg % game.terrain.airports.length
      : -1;
  const dtA =
    game.directTo != null
      ? game.terrain.airports[game.directTo]
      : cpIdx >= 0
        ? game.terrain.airports[cpIdx]
        : null;
  if (dtA) {
    ctx.strokeStyle = 'rgba(127,212,255,0.7)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo((dtA.x - plane.x) * s, -(dtA.z - plane.z) * s);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
  }
  game.terrain.airports.forEach((a, i) => {
    const ax = (a.x - plane.x) * s;
    const ay = -(a.z - plane.z) * s;
    const sel = i === game.directTo || i === cpIdx;
    ctx.strokeStyle = sel ? '#7fd4ff' : 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax - Math.sin(a.hdg) * 6, ay + Math.cos(a.hdg) * 6);
    ctx.lineTo(ax + Math.sin(a.hdg) * 6, ay - Math.cos(a.hdg) * 6);
    ctx.stroke();
    if (sel) {
      ctx.beginPath();
      ctx.arc(ax, ay, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  });
  if (game.mode === 'rings') {
    for (const r of game.world.rings) {
      const rx = (r.x - plane.x) * s;
      const ry = -(r.z - plane.z) * s;
      ctx.fillStyle =
        r.flash > 0
          ? '#6f6'
          : r.kind === 1
            ? '#6fd8ff'
            : r.kind === 2
              ? '#ff72cc'
              : r.kind === 3
                ? '#fff08a'
                : '#ffd24d';
      ctx.beginPath();
      ctx.arc(rx, ry, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.rotate(plane.yaw);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.lineTo(-5, 5);
  ctx.lineTo(5, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '11px Consolas, monospace';
  ctx.textAlign = 'center';
  if (game.compassRotate) {
    const nr = mr - 14;
    ctx.fillText('N', mcx - nr * Math.sin(plane.yaw), mcy - nr * Math.cos(plane.yaw));
  } else {
    ctx.fillText('N', mcx, mcy - mr + 14);
  }

  if (game.mode === 'rings') {
    let nr: Ring | null = null,
      nd = Infinity;
    for (const r of game.world.rings) {
      const d = Math.hypot(r.x - plane.x, r.y - plane.y, r.z - plane.z);
      if (d < nd) {
        nd = d;
        nr = r;
      }
    }
    if (nr) {
      const R2 = game.renderer;
      ctx.textAlign = 'right';
      ctx.font = '13px Consolas, monospace';
      ctx.fillStyle = 'rgba(255,210,77,0.8)';
      ctx.fillText(
        `NEXT RING ${metric ? Math.round(nd) : Math.round(nd * 3.281)} ${metric ? 'm' : 'ft'}`,
        W - 16,
        76,
      );
      const cam = R2.camPos ?? [0, 0, 0];
      const dx = nr.x - cam[0],
        dy = nr.y - cam[1],
        dz = nr.z - cam[2];
      const zc = dx * R2.F[0] + dy * R2.F[1] + dz * R2.F[2];
      const xc = dx * R2.R[0] + dy * R2.R[1] + dz * R2.R[2];
      const yc = dx * R2.U[0] + dy * R2.U[1] + dz * R2.U[2];
      const onScreen = R2.project([nr.x, nr.y, nr.z]);
      if (onScreen) {
        ctx.strokeStyle = 'rgba(255,210,77,0.85)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(onScreen[0], onScreen[1] - 10);
        ctx.lineTo(onScreen[0] + 7, onScreen[1]);
        ctx.lineTo(onScreen[0], onScreen[1] + 10);
        ctx.lineTo(onScreen[0] - 7, onScreen[1]);
        ctx.closePath();
        ctx.stroke();
        ctx.lineWidth = 1;
      } else {
        const ang = Math.atan2(-yc, zc < 0 ? -xc : xc) + (zc < 0 ? Math.PI : 0);
        const rad2 = Math.min(W, H) * 0.36;
        const ax = W / 2 + Math.cos(ang) * rad2,
          ay = H / 2 + Math.sin(ang) * rad2;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(255,210,77,0.9)';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -7);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-6, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const ts = game.touch.state;
  if (ts.active) {
    ctx.save();
    ctx.lineWidth = 2;
    if (ts.stickOn) {
      ctx.strokeStyle = 'rgba(255, 210, 77, 0.35)';
      ctx.beginPath();
      ctx.arc(ts.stickCx, ts.stickCy, 60, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 210, 77, 0.45)';
      ctx.beginPath();
      ctx.arc(ts.stickCx + ts.stickX * 60, ts.stickCy + ts.stickY * 60, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    if (ts.throttle != null) {
      const tx = W - 34;
      ctx.strokeStyle = 'rgba(255, 210, 77, 0.35)';
      ctx.beginPath();
      ctx.moveTo(tx, 24);
      ctx.lineTo(tx, H - 24);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 210, 77, 0.55)';
      rr(ctx, tx - 16, ts.throttleY - 26, 32, 52, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 210, 77, 0.9)';
      ctx.font = '12px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(ts.throttle * 100)}%`, tx, ts.throttleY - 34);
    }
    ctx.restore();
  }
}
