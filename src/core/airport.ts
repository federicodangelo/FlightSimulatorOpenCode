import type { Vec2 } from './types.ts';

export interface Airport {
  x: number;
  z: number;
  hdg: number;
  len: number;
  wid: number;
  padR: number;
  padH: number;
  code: string;
  numA: string;
  numB: string;
}

export interface RwyFrame {
  ax: number;
  az: number;
  px: number;
  pz: number;
}

export const RWY_LEN = 1000;
export const RWY_WID = 40;
export const PAD_R = 650;
export const PAD_BLEND = 300;
export const MIN_SPACING = 3000;
const AIRPORT_COUNT_MIN = 2;
const AIRPORT_COUNT_SPAN = 3;
const SITE_TRIES = 240;
const GOLDEN_ANGLE = 2.399963;
const SITE_JITTER = 0.7;
const NEAR_DIST_BASE_M = 250;
const NEAR_RING_COUNT = 6;
const NEAR_RING_STEP_M = 350;
const FAR_DIST_BASE_M = 3000;
const FAR_RING_COUNT = 8;
const FAR_RING_STEP_M = 550;
const SITE_ALT_MIN_M = 12;
const SITE_ALT_MAX_M = 420;
const SITE_SPREAD_MAX_M = 18;
const SITE_SCORE_ACCEPT = 12;

const smoothT = (t: number): number => t * t * (3 - 2 * t);

const fmtRwy = (n: number): string => String(n === 0 ? 36 : n).padStart(2, '0');

export function runwayNumbers(hdg: number): [string, string] {
  const deg = ((((hdg * 180) / Math.PI) % 360) + 360) % 360;
  const n = Math.round(deg / 10) % 36;
  return [fmtRwy(n), fmtRwy((n + 18) % 36)];
}

export function rwyFrame(a: Airport): RwyFrame {
  const ax = Math.sin(a.hdg),
    az = Math.cos(a.hdg);
  return { ax, az, px: az, pz: -ax };
}

export function rwyLocal(a: Airport, x: number, z: number): Vec2 {
  const f = rwyFrame(a);
  const dx = x - a.x,
    dz = z - a.z;
  return [dx * f.ax + dz * f.az, dx * f.px + dz * f.pz];
}

export function onRunway(a: Airport, x: number, z: number, margin = 0): boolean {
  const [al, la] = rwyLocal(a, x, z);
  return Math.abs(al) <= a.len / 2 + margin && Math.abs(la) <= a.wid / 2 + margin;
}

export function nearAirport(airports: Airport[], x: number, z: number, margin: number): boolean {
  for (const a of airports) {
    const dx = x - a.x,
      dz = z - a.z;
    if (dx * dx + dz * dz < (a.padR + margin) * (a.padR + margin)) return true;
  }
  return false;
}

export function flattenHeight(airports: Airport[], x: number, z: number, h: number): number {
  for (const a of airports) {
    const d = Math.hypot(x - a.x, z - a.z);
    if (d < a.padR) return a.padH;
    if (d < a.padR + PAD_BLEND) {
      const t = smoothT((d - a.padR) / PAD_BLEND);
      return a.padH + (h - a.padH) * t;
    }
  }
  return h;
}

const PROBES: [number, number][] = [
  [500, 0],
  [-500, 0],
  [0, 60],
  [0, -60],
  [350, 60],
  [-350, -60],
  [500, 25],
  [-500, -25],
];

function makeAirport(x: number, z: number, hdg: number, padH: number, rand: () => number): Airport {
  const [numA, numB] = runwayNumbers(hdg);
  let code = '';
  for (let i = 0; i < 3; i++) code += String.fromCharCode(65 + Math.floor(rand() * 26));
  return { x, z, hdg, len: RWY_LEN, wid: RWY_WID, padR: PAD_R, padH, code, numA, numB };
}

export function placeAirports(
  height: (x: number, z: number) => number,
  rand: () => number,
): Airport[] {
  const count = AIRPORT_COUNT_MIN + Math.floor(rand() * AIRPORT_COUNT_SPAN);
  const airports: Airport[] = [];
  for (let n = 0; n < count; n++) {
    const near = n === 0;
    let best: Airport | null = null;
    let bestScore = -1;
    for (let i = 0; i < SITE_TRIES; i++) {
      const ang = i * GOLDEN_ANGLE + rand() * SITE_JITTER;
      const dist = near
        ? NEAR_DIST_BASE_M + (i % NEAR_RING_COUNT) * NEAR_RING_STEP_M + rand() * NEAR_RING_STEP_M
        : FAR_DIST_BASE_M + (i % FAR_RING_COUNT) * FAR_RING_STEP_M + rand() * FAR_RING_STEP_M;
      const cx = Math.cos(ang) * dist,
        cz = Math.sin(ang) * dist;
      if (airports.some((a) => (cx - a.x) ** 2 + (cz - a.z) ** 2 < MIN_SPACING * MIN_SPACING))
        continue;
      const hdg = rand() * Math.PI * 2;
      const ax = Math.sin(hdg),
        az = Math.cos(hdg);
      const h0 = height(cx, cz);
      if (h0 < SITE_ALT_MIN_M || h0 > SITE_ALT_MAX_M) continue;
      let mn = h0,
        mx = h0;
      for (const [du, dv] of PROBES) {
        const h = height(cx + ax * du + az * dv, cz + az * du - ax * dv);
        if (h < mn) mn = h;
        if (h > mx) mx = h;
      }
      const spread = mx - mn;
      if (spread > SITE_SPREAD_MAX_M) continue;
      if (SITE_SPREAD_MAX_M - spread > bestScore) {
        bestScore = SITE_SPREAD_MAX_M - spread;
        best = makeAirport(cx, cz, hdg, h0, rand);
      }
      if (bestScore > SITE_SCORE_ACCEPT) break;
    }
    if (best) airports.push(best);
  }
  return airports;
}
