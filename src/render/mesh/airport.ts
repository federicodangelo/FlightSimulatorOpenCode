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
const TAXI: C3 = [0.44, 0.44, 0.47];
const ASPHALT: C3 = [0.2, 0.2, 0.22];
const MARK: C3 = [0.92, 0.92, 0.94];
const YELLOW: C3 = [0.85, 0.66, 0.14];
const STEEL: C3 = [0.42, 0.44, 0.47];
const ROOF: C3 = [0.3, 0.31, 0.34];
const DOOR: C3 = [0.18, 0.19, 0.21];
const ORANGE: C3 = [0.95, 0.45, 0.15];
const TOWERW: C3 = [0.8, 0.8, 0.84];
const GLASSC: C3 = [0.32, 0.52, 0.72];
const TANKC: C3 = [0.88, 0.89, 0.92];
const PUMP: C3 = [0.68, 0.22, 0.2];

const TLY0 = 16;
const TLY1 = 28;
const TAL_END = 50;
const CON_AL = 110;
const TOWER_AL = 20;
const TOWER_LA = 40;
const TOWER_BEACON_Y = 21.9;
const BEACON_RATE = 2.1;
const BEACON_R = 1.3;
const BEACON_FACES = 4;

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
  time: number,
): number {
  const dark = Math.min(1, Math.max(0, (0.42 - ctx.env.AMB) / 0.12));
  if (dark < 0.03) return o;
  const aEdge = 0.35 + 0.55 * dark;
  const spin = time * BEACON_RATE;
  for (const a of terrain.airports) {
    if (Math.hypot(a.x - cam[0], a.z - cam[2]) > DRAW_DIST_M) continue;
    const f = rwyFrame(a);
    const rp = (al: number, la: number): P3 => [
      a.x + f.ax * al + f.px * la,
      a.padH + LIGHT_LIFT,
      a.z + f.az * al + f.pz * la,
    ];
    const hw = a.wid / 2;
    const GLOW_H = 1.8;
    const glowAt = (p: P3, c: C3, al: number, r: number): number => {
      let tx = cam[0] - p[0],
        tz = cam[2] - p[2];
      let tl = Math.hypot(tx, tz);
      if (tl < 0.001) {
        tx = 1;
        tz = 0;
        tl = 1;
      }
      const ux = tz / tl,
        uz = -tx / tl;
      const yb = p[1];
      const yt = p[1] + GLOW_H * r;
      const q: P3[] = [
        [p[0] - ux * r, yb, p[2] - uz * r],
        [p[0] + ux * r, yb, p[2] + uz * r],
        [p[0] + ux * r, yt, p[2] + uz * r],
        [p[0] - ux * r, yt, p[2] - uz * r],
      ];
      for (const i of [0, 1, 2, 0, 2, 3])
        o = ctx.pushV(d, o, q[i][0], q[i][1], q[i][2], c[0], c[1], c[2], al);
      return o;
    };
    const glow = (al: number, la: number, c: C3, al2: number, r: number): number =>
      glowAt(rp(al, la), c, al2, r);
    for (const e of [1, -1]) {
      const th = e * (a.len / 2);
      for (let la = -hw + 2; la <= hw - 2; la += 8) {
        o = glow(th - e * 2, la, [0.2, 1, 0.4], aEdge, 1.6);
      }
      for (let al = -a.len / 2 + 10; al <= a.len / 2 - 10; al += 60) {
        o = glow(al, e * (hw + 1.5), [1, 1, 0.9], aEdge * 0.9, 1.4);
      }
    }
    for (let al = -a.len / 2 + TAL_END; al <= a.len / 2 - TAL_END; al += 45) {
      o = glow(al, hw + TLY0 + 0.8, [0.25, 0.45, 1], aEdge * 0.85, 1.1);
      o = glow(al, hw + TLY1 - 0.8, [0.25, 0.45, 1], aEdge * 0.85, 1.1);
    }
    const tcx = a.x + f.ax * TOWER_AL + f.px * (hw + TOWER_LA);
    const tcz = a.z + f.az * TOWER_AL + f.pz * (hw + TOWER_LA);
    for (let k = 0; k < BEACON_FACES; k++) {
      const ph = (k * Math.PI) / 2;
      const dx = f.ax * Math.cos(ph) + f.px * Math.sin(ph);
      const dz = f.az * Math.cos(ph) + f.pz * Math.sin(ph);
      const lit = Math.max(0, Math.cos(spin - ph));
      const aq = aEdge * (0.05 + 0.95 * lit * lit * lit * lit);
      o = glowAt(
        [tcx + dx * BEACON_R, a.padH + TOWER_BEACON_Y, tcz + dz * BEACON_R],
        [1, 0.2, 0.15],
        aq,
        1.4,
      );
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

  o = buildTaxiway(ctx, d, o, a, pt, gsh);
  o = buildTower(ctx, d, o, a, pt, vsh);
  o = buildFuelFarm(ctx, d, o, a, pt, vsh);
  o = buildWindsock(ctx, d, o, a, pt, vsh);
  o = buildHangar(ctx, d, o, a, pt, vsh);
  return o;
}

function buildTaxiway(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  a: Airport,
  pt: (al: number, la: number, y: number) => P3,
  sh: number,
): number {
  const hw = a.wid / 2;
  const tly0 = hw + TLY0,
    tly1 = hw + TLY1,
    tlc = hw + (TLY0 + TLY1) / 2;
  const tal0 = -a.len / 2 + TAL_END,
    tal1 = a.len / 2 - TAL_END;
  const y = a.padH + APRON_LIFT + 0.01;
  const my = a.padH + MARK_LIFT;
  const r2 = (al0: number, al1: number, la0: number, la1: number, yy: number, c: C3): number =>
    quad(ctx, d, o, pt(al0, la0, yy), pt(al1, la0, yy), pt(al1, la1, yy), pt(al0, la1, yy), c, sh);
  o = r2(tal0, tal1, tly0, tly1, y, TAXI);
  for (const ca of [-a.len / 2 + CON_AL, 0, a.len / 2 - CON_AL]) {
    o = r2(ca - 6, ca + 6, hw, tly1, y, TAXI);
    o = r2(ca - 6, ca + 6, hw + 1.4, hw + 2.2, my, YELLOW);
    for (let k = 0; k < 3; k++) {
      const c0 = ca - 6 + k * 4 + 0.6;
      o = r2(c0, c0 + 2.8, hw + 3.1, hw + 3.4, my, YELLOW);
    }
  }
  o = r2(tal0, tal1, tlc - 0.5, tlc + 0.5, my, YELLOW);
  o = r2(tal0, tal1, tly0 + 0.2, tly0 + 0.5, my, YELLOW);
  o = r2(tal0, tal1, tly1 - 0.5, tly1 - 0.2, my, YELLOW);
  o = r2(-a.len / 2 + 2, a.len / 2 - 2, hw - 2.5, hw - 1, my, MARK);
  o = r2(-a.len / 2 + 2, a.len / 2 - 2, -hw + 1, -hw + 2.5, my, MARK);
  for (const sa of [65, 110]) {
    o = r2(sa - 0.4, sa + 0.4, tly1, hw + 52, my, YELLOW);
    o = r2(sa - 6, sa + 6, hw + 52, hw + 53, my, YELLOW);
  }
  o = r2(-56, -54, tlc, a.wid / 2 + 49, my, YELLOW);
  return o;
}

function buildTower(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  a: Airport,
  pt: (al: number, la: number, y: number) => P3,
  sh: number,
): number {
  const la = a.wid / 2 + TOWER_LA;
  const y0 = a.padH + APRON_LIFT;
  const s0 = TOWER_AL - 4,
    s1 = TOWER_AL + 4;
  const l0 = la - 4,
    l1 = la + 4;
  const y1 = y0 + 16;
  o = quad(ctx, d, o, pt(s0, l0, y0), pt(s1, l0, y0), pt(s1, l0, y1), pt(s0, l0, y1), TOWERW, sh);
  o = quad(ctx, d, o, pt(s0, l1, y0), pt(s1, l1, y0), pt(s1, l1, y1), pt(s0, l1, y1), TOWERW, sh);
  o = quad(ctx, d, o, pt(s0, l0, y0), pt(s0, l1, y0), pt(s0, l1, y1), pt(s0, l0, y1), TOWERW, sh);
  o = quad(ctx, d, o, pt(s1, l0, y0), pt(s1, l1, y0), pt(s1, l1, y1), pt(s1, l0, y1), TOWERW, sh);
  const c0 = TOWER_AL - 6,
    c1 = TOWER_AL + 6;
  const cl0 = la - 6,
    cl1 = la + 6;
  const cy1 = y1 - 2,
    cy2 = y1 + 3;
  o = quad(
    ctx,
    d,
    o,
    pt(s0, l0, y1),
    pt(s1, l0, y1),
    pt(c1, cl0, cy1),
    pt(c0, cl0, cy1),
    TOWERW,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(s0, l1, y1),
    pt(s1, l1, y1),
    pt(c1, cl1, cy1),
    pt(c0, cl1, cy1),
    TOWERW,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(s0, l0, y1),
    pt(s0, l1, y1),
    pt(c0, cl1, cy1),
    pt(c0, cl0, cy1),
    TOWERW,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(s1, l0, y1),
    pt(s1, l1, y1),
    pt(c1, cl1, cy1),
    pt(c1, cl0, cy1),
    TOWERW,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(c0, cl0, cy1),
    pt(c1, cl0, cy1),
    pt(c1, cl0, cy2),
    pt(c0, cl0, cy2),
    GLASSC,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(c0, cl1, cy1),
    pt(c1, cl1, cy1),
    pt(c1, cl1, cy2),
    pt(c0, cl1, cy2),
    GLASSC,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(c0, cl0, cy1),
    pt(c0, cl1, cy1),
    pt(c0, cl1, cy2),
    pt(c0, cl0, cy2),
    GLASSC,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(c1, cl0, cy1),
    pt(c1, cl1, cy1),
    pt(c1, cl1, cy2),
    pt(c1, cl0, cy2),
    GLASSC,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(c0, cl0, cy2),
    pt(c1, cl0, cy2),
    pt(c1, cl1, cy2),
    pt(c0, cl1, cy2),
    ROOF,
    sh,
  );
  for (const [du, dv] of [
    [0.12, 0],
    [0, 0.12],
  ]) {
    o = quad(
      ctx,
      d,
      o,
      pt(TOWER_AL - du, la - dv, cy2),
      pt(TOWER_AL + du, la + dv, cy2),
      pt(TOWER_AL + du, la + dv, cy2 + 2.6),
      pt(TOWER_AL - du, la - dv, cy2 + 2.6),
      STEEL,
      sh,
    );
  }
  return o;
}

function buildFuelFarm(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  a: Airport,
  pt: (al: number, la: number, y: number) => P3,
  sh: number,
): number {
  const hw = a.wid / 2;
  const ha = -80;
  const lc = hw + 85;
  const y0 = a.padH + APRON_LIFT;
  const r = 2.5,
    len = 12,
    yc = y0 + 3.4;
  const a0 = ha - len / 2,
    a1 = ha + len / 2;
  const N = 6;
  for (let i = 0; i < N; i++) {
    const t0 = (i / N) * Math.PI * 2,
      t1 = ((i + 1) / N) * Math.PI * 2;
    const la0 = lc + Math.cos(t0) * r,
      la1 = lc + Math.cos(t1) * r;
    const yA = yc + Math.sin(t0) * r,
      yB = yc + Math.sin(t1) * r;
    if (Math.sin((t0 + t1) / 2) > -0.3)
      o = quad(
        ctx,
        d,
        o,
        pt(a0, la0, yA),
        pt(a1, la0, yA),
        pt(a1, la1, yB),
        pt(a0, la1, yB),
        TANKC,
        sh,
      );
    o = tri(ctx, d, o, pt(a0, lc, yc), pt(a0, la0, yA), pt(a0, la1, yB), TANKC, sh * 0.85);
    o = tri(ctx, d, o, pt(a1, lc, yc), pt(a1, la1, yB), pt(a1, la0, yA), TANKC, sh);
  }
  for (const leg of [a0 + 2, ha, a1 - 2]) {
    o = quad(
      ctx,
      d,
      o,
      pt(leg - 0.3, lc - 0.3, y0),
      pt(leg + 0.3, lc - 0.3, y0),
      pt(leg + 0.3, lc - 0.3, yc - r * 0.6),
      pt(leg - 0.3, lc - 0.3, yc - r * 0.6),
      STEEL,
      sh,
    );
    o = quad(
      ctx,
      d,
      o,
      pt(leg - 0.3, lc + 0.3, y0),
      pt(leg + 0.3, lc + 0.3, y0),
      pt(leg + 0.3, lc + 0.3, yc - r * 0.6),
      pt(leg - 0.3, lc + 0.3, yc - r * 0.6),
      STEEL,
      sh,
    );
  }
  const pa = ha + 20,
    pl = lc;
  const ph = 2.4,
    pw = 1.6;
  o = quad(
    ctx,
    d,
    o,
    pt(pa - pw, pl - pw, y0),
    pt(pa + pw, pl - pw, y0),
    pt(pa + pw, pl - pw, y0 + ph),
    pt(pa - pw, pl - pw, y0 + ph),
    PUMP,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(pa - pw, pl + pw, y0),
    pt(pa + pw, pl + pw, y0),
    pt(pa + pw, pl + pw, y0 + ph),
    pt(pa - pw, pl + pw, y0 + ph),
    PUMP,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(pa - pw, pl - pw, y0),
    pt(pa - pw, pl + pw, y0),
    pt(pa - pw, pl + pw, y0 + ph),
    pt(pa - pw, pl - pw, y0 + ph),
    PUMP,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(pa + pw, pl - pw, y0),
    pt(pa + pw, pl + pw, y0),
    pt(pa + pw, pl + pw, y0 + ph),
    pt(pa + pw, pl - pw, y0 + ph),
    PUMP,
    sh,
  );
  o = quad(
    ctx,
    d,
    o,
    pt(pa - pw, pl - pw, y0 + ph),
    pt(pa + pw, pl - pw, y0 + ph),
    pt(pa + pw, pl + pw, y0 + ph),
    pt(pa - pw, pl + pw, y0 + ph),
    TANKC,
    sh,
  );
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
