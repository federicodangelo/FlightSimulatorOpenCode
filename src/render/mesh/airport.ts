import { type Airport, rwyFrame } from '../../core/airport.ts';
import type { TerrainField } from '../../core/terrain.ts';
import type { Vec3 } from '../../core/types.ts';
import type { MeshCtx } from './common.ts';

type P3 = [number, number, number];
type C3 = [number, number, number];

const DRAW_DIST_M = 4000;
const PAD_LIFT = 0.02;
const APRON_LIFT = 0.04;
export const RWY_LIFT = 0.06;
const MARK_LIFT = 0.1;
const LIGHT_LIFT = 0.3;

const PAD: C3 = [0.5, 0.48, 0.37];
const CONCRETE: C3 = [0.5, 0.5, 0.52];
const ASPHALT: C3 = [0.2, 0.2, 0.22];
const MARK: C3 = [0.92, 0.92, 0.94];
const STEEL: C3 = [0.42, 0.44, 0.47];
const ROOF: C3 = [0.3, 0.31, 0.34];
const DOOR: C3 = [0.18, 0.19, 0.21];
const ORANGE: C3 = [0.95, 0.45, 0.15];

const SEG = [
  [1.8, 7.2, 13.8, 16],
  [6.8, 9, 8, 16],
  [6.8, 9, 0, 8],
  [1.8, 7.2, 0, 2.2],
  [0, 2.2, 0, 8],
  [0, 2.2, 8, 16],
  [1.8, 7.2, 6.9, 9.1],
];
const DIGITS: Record<string, number> = {
  '0': 63,
  '1': 6,
  '2': 91,
  '3': 79,
  '4': 102,
  '5': 109,
  '6': 125,
  '7': 7,
  '8': 127,
  '9': 111,
};

function push(ctx: MeshCtx, d: Float32Array, o: number, p: P3, c: C3, sh: number): number {
  return ctx.pushV(d, o, p[0], p[1], p[2], c[0] * sh, c[1] * sh, c[2] * sh, 1);
}

function quad(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  p0: P3,
  p1: P3,
  p2: P3,
  p3: P3,
  c: C3,
  sh: number,
): number {
  o = push(ctx, d, o, p0, c, sh);
  o = push(ctx, d, o, p1, c, sh);
  o = push(ctx, d, o, p2, c, sh);
  o = push(ctx, d, o, p0, c, sh);
  o = push(ctx, d, o, p2, c, sh);
  o = push(ctx, d, o, p3, c, sh);
  return o;
}

function tri(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  p0: P3,
  p1: P3,
  p2: P3,
  c: C3,
  sh: number,
): number {
  o = push(ctx, d, o, p0, c, sh);
  o = push(ctx, d, o, p1, c, sh);
  o = push(ctx, d, o, p2, c, sh);
  return o;
}

export function buildAirports(
  ctx: MeshCtx,
  terrain: TerrainField,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  for (const a of terrain.airports) {
    if (Math.hypot(a.x - cam[0], a.z - cam[2]) > DRAW_DIST_M) continue;
    o = buildAirport(ctx, a, d, o);
  }
  return o;
}

export function buildRunwayLights(
  ctx: MeshCtx,
  terrain: TerrainField,
  cam: Vec3,
  d: Float32Array,
  o: number,
): number {
  const dark = Math.min(1, Math.max(0, (0.42 - ctx.env.AMB) / 0.12));
  if (dark < 0.03) return o;
  const aEdge = 0.35 + 0.55 * dark;
  for (const a of terrain.airports) {
    if (Math.hypot(a.x - cam[0], a.z - cam[2]) > DRAW_DIST_M) continue;
    const f = rwyFrame(a);
    const rp = (al: number, la: number): P3 => [
      a.x + f.ax * al + f.px * la,
      a.padH + LIGHT_LIFT,
      a.z + f.az * al + f.pz * la,
    ];
    const hw = a.wid / 2;
    const glow = (p: P3, c: C3, al: number, r: number): number => {
      const q: P3[] = [
        [p[0] - r, p[1], p[2] - r],
        [p[0] + r, p[1], p[2] - r],
        [p[0] + r, p[1], p[2] + r],
        [p[0] - r, p[1], p[2] + r],
      ];
      for (const i of [0, 1, 2, 0, 2, 3])
        o = ctx.pushV(d, o, q[i][0], q[i][1], q[i][2], c[0], c[1], c[2], al);
      return o;
    };
    for (const e of [1, -1]) {
      const th = e * (a.len / 2);
      for (let la = -hw + 2; la <= hw - 2; la += 8) {
        o = glow(rp(th - e * 2, la), [0.2, 1, 0.4], aEdge, 1.6);
      }
      for (let al = -a.len / 2 + 10; al <= a.len / 2 - 10; al += 60) {
        o = glow(rp(al, e * (hw + 1.5)), [1, 1, 0.9], aEdge * 0.9, 1.4);
      }
    }
  }
  return o;
}

function buildAirport(ctx: MeshCtx, a: Airport, d: Float32Array, o: number): number {
  const f = rwyFrame(a);
  const y0 = a.padH;
  const rp = (al: number, la: number): [number, number] => [
    a.x + f.ax * al + f.px * la,
    a.z + f.az * al + f.pz * la,
  ];
  const pt = (al: number, la: number, y: number): P3 => {
    const [x, z] = rp(al, la);
    return [x, y, z];
  };
  const rect = (
    al0: number,
    al1: number,
    la0: number,
    la1: number,
    y: number,
    c: C3,
    sh: number,
  ): number =>
    quad(ctx, d, o, pt(al0, la0, y), pt(al1, la0, y), pt(al1, la1, y), pt(al0, la1, y), c, sh);

  const gsh = ctx.env.AMB + (1 - ctx.env.AMB) * Math.max(0, ctx.env.L[1]);
  const vsh = ctx.env.AMB + (1 - ctx.env.AMB) * 0.5;

  const S = 24;
  for (let i = 0; i < S; i++) {
    const a0 = (i / S) * Math.PI * 2,
      a1 = ((i + 1) / S) * Math.PI * 2;
    o = tri(
      ctx,
      d,
      o,
      pt(0, 0, y0 + PAD_LIFT),
      pt(Math.cos(a0) * a.padR, Math.sin(a0) * a.padR, y0 + PAD_LIFT),
      pt(Math.cos(a1) * a.padR, Math.sin(a1) * a.padR, y0 + PAD_LIFT),
      PAD,
      gsh,
    );
  }

  const hw = a.wid / 2;
  o = rect(-140, 140, hw + 8, hw + 108, y0 + APRON_LIFT, CONCRETE, gsh);
  o = rect(-a.len / 2, a.len / 2, -hw, hw, y0 + RWY_LIFT, ASPHALT, gsh);

  const my = y0 + MARK_LIFT;
  const sw = (a.wid - 10) / 6;
  for (const e of [1, -1]) {
    const base = e * (a.len / 2 - 4);
    for (let k = 0; k < 6; k++) {
      const la0 = -hw + 5 + k * sw;
      o = rect(base, base - e * 26, la0, la0 + sw, my, MARK, gsh);
    }
  }
  for (let p = -a.len / 2 + 70; p < a.len / 2 - 70; p += 55) {
    o = rect(p, p + 24, -0.9, 0.9, my, MARK, gsh);
  }
  o = drawNumber(ctx, d, o, a, a.numA, -a.len / 2 + 58, 1, my, gsh);
  o = drawNumber(ctx, d, o, a, a.numB, a.len / 2 - 58, -1, my, gsh);

  o = buildWindsock(ctx, d, o, a, pt, vsh);
  o = buildHangar(ctx, d, o, a, pt, vsh);
  return o;
}

function drawNumber(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  a: Airport,
  num: string,
  along0: number,
  dir: number,
  y: number,
  sh: number,
): number {
  const lats = dir > 0 ? [-7.5, 7.5] : [7.5, -7.5];
  const rp = (al: number, la: number): P3 => {
    const [x, z] = rpOf(a, al, la);
    return [x, y, z];
  };
  for (let di = 0; di < 2; di++) {
    const mask = DIGITS[num[di]] ?? 0;
    const latC = lats[di];
    for (let s = 0; s < 7; s++) {
      if (!(mask & (1 << s))) continue;
      const [u0, u1, v0, v1] = SEG[s];
      const p00 = rp(along0 + dir * v0, latC + dir * (u0 - 4.5));
      const p01 = rp(along0 + dir * v0, latC + dir * (u1 - 4.5));
      const p11 = rp(along0 + dir * v1, latC + dir * (u1 - 4.5));
      const p10 = rp(along0 + dir * v1, latC + dir * (u0 - 4.5));
      o = quad(ctx, d, o, p00, p01, p11, p10, MARK, sh);
    }
  }
  return o;
}

function rpOf(a: Airport, al: number, la: number): [number, number] {
  const f = rwyFrame(a);
  return [a.x + f.ax * al + f.px * la, a.z + f.az * al + f.pz * la];
}

function buildWindsock(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  a: Airport,
  pt: (al: number, la: number, y: number) => P3,
  sh: number,
): number {
  const al = -a.len / 2 + 15,
    la = a.wid / 2 + 18;
  const top = a.padH + 7;
  for (const [du, dv] of [
    [0.12, 0],
    [0, 0.12],
  ]) {
    o = quad(
      ctx,
      d,
      o,
      pt(al - du, la - dv, a.padH),
      pt(al + du, la + dv, a.padH),
      pt(al + du, la + dv, top),
      pt(al - du, la - dv, top),
      STEEL,
      sh,
    );
  }
  const bands: [number, number, number, C3][] = [
    [0, 2, 1.5, ORANGE],
    [2, 4, 1.05, MARK],
    [4, 6, 0.55, ORANGE],
  ];
  const [bx, bz] = rpOf(a, al, la);
  const f = rwyFrame(a);
  const w = ctx.wind;
  const spd = Math.hypot(w[0], w[1]);
  const k = Math.min(1, spd / 6);
  let dx = w[0],
    dz = w[1];
  if (spd < 0.001) {
    dx = f.ax;
    dz = f.az;
  } else {
    dx /= spd;
    dz /= spd;
  }
  let ddx = dx * (0.25 + 0.75 * k),
    ddy = -(1 - k) * 1.1,
    ddz = dz * (0.25 + 0.75 * k);
  const dl = Math.hypot(ddx, ddy, ddz) || 1;
  ddx /= dl;
  ddy /= dl;
  ddz /= dl;
  let ux = ddz,
    uz = -ddx;
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul;
  uz /= ul;
  const vx = ddy * uz,
    vy = ddz * ux - ddx * uz,
    vz = -ddy * ux;
  const ring = (s: number, t: number, r: number): P3 => [
    bx + ddx * s + (ux * Math.cos(t) + vx * Math.sin(t)) * r,
    top - 0.15 + ddy * s + vy * Math.sin(t) * r,
    bz + ddz * s + (uz * Math.cos(t) + vz * Math.sin(t)) * r,
  ];
  const N = 6;
  for (const [s0, s1, r1, c] of bands) {
    const r0 = s0 === 0 ? 1.7 : r1 + 0.35;
    for (let i = 0; i < N; i++) {
      const t0 = (i / N) * Math.PI * 2,
        t1 = ((i + 1) / N) * Math.PI * 2;
      o = quad(
        ctx,
        d,
        o,
        ring(s0, t0, r0),
        ring(s1, t0, r1),
        ring(s1, t1, r1),
        ring(s0, t1, r0),
        c,
        sh,
      );
    }
  }
  return o;
}

function buildHangar(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  a: Airport,
  pt: (al: number, la: number, y: number) => P3,
  sh: number,
): number {
  const ha = -80,
    hl = a.wid / 2 + 62;
  const y0 = a.padH + APRON_LIFT,
    y1 = y0 + 12;
  const A0 = ha - 25,
    A1 = ha + 25,
    L0 = hl - 13,
    L1 = hl + 13;
  o = quad(
    ctx,
    d,
    o,
    pt(A0, L0, y1),
    pt(A1, L0, y1),
    pt(A1, hl, y1 + 4),
    pt(A0, hl, y1 + 4),
    ROOF,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(A0, hl, y1 + 4),
    pt(A1, hl, y1 + 4),
    pt(A1, L1, y1),
    pt(A0, L1, y1),
    ROOF,
    sh,
  );
  o = tri(ctx, d, o, pt(A0, L0, y1), pt(A0, L1, y1), pt(A0, hl, y1 + 4), STEEL, sh);
  o = tri(ctx, d, o, pt(A1, L0, y1), pt(A1, hl, y1 + 4), pt(A1, L1, y1), STEEL, sh);
  o = quad(ctx, d, o, pt(A0, L0, y0), pt(A1, L0, y0), pt(A1, L0, y1), pt(A0, L0, y1), STEEL, sh);
  o = quad(ctx, d, o, pt(A0, L1, y0), pt(A1, L1, y0), pt(A1, L1, y1), pt(A0, L1, y1), STEEL, sh);
  o = quad(ctx, d, o, pt(A0, L0, y0), pt(A0, L1, y0), pt(A0, L1, y1), pt(A0, L0, y1), STEEL, sh);
  o = quad(ctx, d, o, pt(A1, L0, y0), pt(A1, L1, y0), pt(A1, L1, y1), pt(A1, L0, y1), STEEL, sh);
  o = quad(
    ctx,
    d,
    o,
    pt(A1, L0 + 3, y0),
    pt(A1, L1 - 3, y0),
    pt(A1, L1 - 3, y0 + 9),
    pt(A1, L0 + 3, y0 + 9),
    DOOR,
    sh,
  );
  return o;
}
