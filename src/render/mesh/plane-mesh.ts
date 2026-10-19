import { cross, dot, norm } from '../../core/noise.ts';
import type { Plane } from '../../core/plane.ts';
import type { RGBA, Vec3 } from '../../core/types.ts';
import { RWY_LIFT } from './airport.ts';
import type { MeshCtx } from './common.ts';

const GEAR_MIN_DEPLOY = 0.03;
const GEAR_HUB_Y = -0.08;
const GEAR_EXT_M = 0.45;
const WHEEL_R_M = 0.3;
const WHEEL_W_M = 0.13;
const STRUT_HALF_W_M = 0.07;
const STRUT_TOP_Y = -0.3;
const STRUT_WHEEL_OVERLAP = 0.4;
const SHADOW_LIFT = RWY_LIFT + 0.02;
const SHADOW_FADE_ALT_M = 350;
const SHADOW_ALPHA = 0.35;
const SHADOW_RX_M = 12.6;
const SHADOW_RZ_M = 6.3;

export interface MeshTri {
  v: Vec3[];
  n: Vec3;
  c: Vec3;
  glass: boolean;
}

export function makePlaneMesh(): MeshTri[] {
  const tris: MeshTri[] = [];
  const push = (v: Vec3[], c: Vec3, glass?: boolean) => {
    for (let i = 1; i < v.length - 1; i++) {
      const a = v[0],
        b = v[i],
        cc = v[i + 1];
      const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2: Vec3 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
      tris.push({ v: [a, b, cc], n: norm(cross(e1, e2)), c: c, glass: !!glass });
    }
  };

  const ring = (z: number, cy: number, r: number): Vec3[] => [
    [0, cy + r, z],
    [r * 0.866, cy + r * 0.5, z],
    [r * 0.866, cy - r * 0.5, z],
    [0, cy - r, z],
    [-r * 0.866, cy - r * 0.5, z],
    [-r * 0.866, cy + r * 0.5, z],
  ];
  const B = ring(2.6, 0.35, 0.75);
  const C = ring(-0.8, 0.3, 0.8);
  const D = ring(-4.6, 0.25, 0.55);
  const Np: Vec3 = [0, 0.35, 5.4];

  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    push([Np, B[i], B[j]], [84, 86, 92]);
  }

  const bodyCols: Vec3[] = [
    [240, 242, 246],
    [216, 52, 52],
    [168, 38, 38],
    [168, 38, 38],
    [216, 52, 52],
    [240, 242, 246],
  ];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    push([B[i], B[j], C[j], C[i]], bodyCols[i]);
    push([C[i], C[j], D[j], D[i]], bodyCols[i]);
  }

  const dc: Vec3 = [0, 0.25, -4.6];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    push([dc, D[i], D[j]], [72, 76, 82]);
  }

  const wing = (s: number) => {
    const top: Vec3[] = [
      [s * 0.8, 0.35, 1.9],
      [s * 7.4, 0.75, 0.9],
      [s * 7.4, 0.75, -0.15],
      [s * 0.8, 0.35, -0.7],
    ];
    const bot = top.map((p) => [p[0], p[1] - 0.14, p[2]] as Vec3);
    push(top, [216, 52, 52]);
    push([bot[0], bot[3], bot[2], bot[1]], [238, 238, 242]);
    push([top[1], top[2], bot[2], bot[1]], [238, 238, 242]);
  };
  wing(1);
  wing(-1);

  const stab = (s: number) => {
    const top: Vec3[] = [
      [s * 0.4, 0.5, -3.5],
      [s * 2.7, 0.62, -4.0],
      [s * 2.7, 0.62, -4.8],
      [s * 0.4, 0.5, -4.5],
    ];
    const bot = top.map((p) => [p[0], p[1] - 0.08, p[2]] as Vec3);
    push(top, [240, 240, 244]);
    push([bot[0], bot[3], bot[2], bot[1]], [205, 205, 210]);
    push([top[1], top[2], bot[2], bot[1]], [240, 240, 244]);
  };
  stab(1);
  stab(-1);

  push(
    [
      [0, 0.8, -3.3],
      [0, 3.3, -4.1],
      [0, 3.1, -4.8],
      [0, 0.8, -4.9],
    ],
    [216, 52, 52],
  );

  const A: Vec3 = [-0.4, 1.15, 2.3],
    Bq: Vec3 = [0.4, 1.15, 2.3],
    Cq: Vec3 = [0.34, 1.42, 0.8],
    Dq: Vec3 = [-0.34, 1.42, 0.8];
  const E: Vec3 = [-0.4, 1.0, 2.7],
    Fq: Vec3 = [0.4, 1.0, 2.7],
    G: Vec3 = [-0.34, 1.0, 0.8],
    H: Vec3 = [0.34, 1.0, 0.8];
  push([A, Bq, Cq, Dq], [72, 118, 175], true);
  push([A, Bq, Fq, E], [88, 135, 192], true);
  push([A, Dq, G, E], [60, 102, 158], true);
  push([Bq, Cq, H, Fq], [60, 102, 158], true);

  return tris;
}

export function buildPlane(
  ctx: MeshCtx,
  plane: Plane,
  mesh: MeshTri[],
  d: Float32Array,
  o: number,
): number {
  const toW = (p: Vec3): Vec3 => [
    plane.x + plane.R[0] * p[0] + plane.U[0] * p[1] + plane.F[0] * p[2],
    plane.y + plane.R[1] * p[0] + plane.U[1] * p[1] + plane.F[1] * p[2],
    plane.z + plane.R[2] * p[0] + plane.U[2] * p[1] + plane.F[2] * p[2],
  ];
  const toN = (n: Vec3): Vec3 => [
    plane.R[0] * n[0] + plane.U[0] * n[1] + plane.F[0] * n[2],
    plane.R[1] * n[0] + plane.U[1] * n[1] + plane.F[1] * n[2],
    plane.R[2] * n[0] + plane.U[2] * n[1] + plane.F[2] * n[2],
  ];
  for (const f of mesh) {
    const wv = f.v.map(toW);
    const nw = toN(f.n);
    let sh = 0.5 + 0.5 * Math.abs(dot(nw, ctx.env.L));
    if (f.glass) sh = Math.min(1.12, sh + 0.28);
    const c = f.c;
    for (const p of wv)
      o = ctx.pushV(
        d,
        o,
        p[0],
        p[1],
        p[2],
        (c[0] * sh) / 255,
        (c[1] * sh) / 255,
        (c[2] * sh) / 255,
        1,
      );
  }

  const pushQuad = (q: Vec3[], n: Vec3, c: Vec3, buf: Float32Array, off: number): number => {
    const wv = q.map(toW);
    const sh = 0.5 + 0.5 * Math.abs(dot(toN(n), ctx.env.L));
    for (let i = 1; i < wv.length - 1; i++) {
      for (const p of [wv[0], wv[i], wv[i + 1]])
        off = ctx.pushV(
          buf,
          off,
          p[0],
          p[1],
          p[2],
          (c[0] * sh) / 255,
          (c[1] * sh) / 255,
          (c[2] * sh) / 255,
          1,
        );
    }
    return off;
  };

  const surf = (
    h0: Vec3,
    h1: Vec3,
    cd: Vec3,
    len: number,
    ang: number,
    c: Vec3,
    buf: Float32Array,
    off: number,
  ): number => {
    h0 = add(h0, [cd[0] * 0.05, cd[1] * 0.05, cd[2] * 0.05]);
    h1 = add(h1, [cd[0] * 0.05, cd[1] * 0.05, cd[2] * 0.05]);
    const dx: Vec3 = [h1[0] - h0[0], h1[1] - h0[1], h1[2] - h0[2]];
    const dl = Math.hypot(dx[0], dx[1], dx[2]);
    const ax: Vec3 = [dx[0] / dl, dx[1] / dl, dx[2] / dl];
    const f0 = add(h0, rotV([cd[0] * len, cd[1] * len, cd[2] * len], ax, ang));
    const f1 = add(h1, rotV([cd[0] * len, cd[1] * len, cd[2] * len], ax, ang));
    const n = norm(cross(dx, [f0[0] - h0[0], f0[1] - h0[1], f0[2] - h0[2]]));
    off = pushQuad([h0, h1, f1, f0], n, c, buf, off);
    const t = 0.05;
    const back = [h0, h1, f1, f0].map(
      (p) => [p[0] - n[0] * t, p[1] - n[1] * t, p[2] - n[2] * t] as Vec3,
    );
    return pushQuad([back[0], back[1], back[2], back[3]], [-n[0], -n[1], -n[2]], c, buf, off);
  };

  const AFT: Vec3 = [0, 0, -1];
  for (const s of [1, -1]) {
    const p0: Vec3 = [s * 0.8, 0.35, -0.7],
      p1: Vec3 = [s * 7.4, 0.75, -0.15];
    const lerpTE = (t: number, dy = 0): Vec3 => [
      p0[0] + (p1[0] - p0[0]) * t,
      p0[1] + (p1[1] - p0[1]) * t + dy,
      p0[2] + (p1[2] - p0[2]) * t,
    ];
    o = surf(lerpTE(0.45), lerpTE(0.95), AFT, 0.5, plane.ail * 0.26, [238, 238, 242], d, o);
    o = surf(
      lerpTE(0.05, -0.14),
      lerpTE(0.42, -0.14),
      AFT,
      0.62,
      -s * plane.flap * 0.6,
      [92, 96, 102],
      d,
      o,
    );
    const s0: Vec3 = [s * 0.4, 0.5, -4.5],
      s1: Vec3 = [s * 2.7, 0.62, -4.8];
    o = surf(s0, s1, AFT, 0.5, s * plane.elev * 0.35, [240, 240, 244], d, o);
  }
  o = surf([0, 0.8, -4.9], [0, 3.1, -4.8], AFT, 0.9, plane.rud * 0.45, [216, 52, 52], d, o);

  if (plane.gear > GEAR_MIN_DEPLOY) {
    const g = plane.gear;
    const wy = GEAR_HUB_Y - GEAR_EXT_M * g;
    for (const [gx, gz] of [
      [0, 2.0],
      [1.7, 0.1],
      [-1.7, 0.1],
    ]) {
      for (const nrm of [
        [0, 0, 1],
        [1, 0, 0],
      ] as Vec3[]) {
        o = pushQuad(
          [
            [gx - STRUT_HALF_W_M, STRUT_TOP_Y, gz],
            [gx + STRUT_HALF_W_M, STRUT_TOP_Y, gz],
            [gx + STRUT_HALF_W_M, wy + STRUT_WHEEL_OVERLAP, gz],
            [gx - STRUT_HALF_W_M, wy + STRUT_WHEEL_OVERLAP, gz],
          ],
          nrm,
          [60, 62, 68],
          d,
          o,
        );
      }
      const wr = WHEEL_R_M * g,
        ww = WHEEL_W_M;
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * Math.PI * 2,
          a1 = ((i + 1) / 6) * Math.PI * 2,
          am = (a0 + a1) / 2;
        const y0 = Math.cos(a0) * wr,
          z0 = Math.sin(a0) * wr,
          y1 = Math.cos(a1) * wr,
          z1 = Math.sin(a1) * wr;
        o = pushQuad(
          [
            [gx - ww, wy + y0, gz + z0],
            [gx - ww, wy + y1, gz + z1],
            [gx + ww, wy + y1, gz + z1],
            [gx + ww, wy + y0, gz + z0],
          ],
          [0, Math.cos(am), Math.sin(am)],
          [28, 28, 32],
          d,
          o,
        );
        for (const [cx, nx] of [
          [gx - ww, -1],
          [gx + ww, 1],
        ]) {
          o = pushQuad(
            [
              [cx, wy, gz],
              [cx, wy + y0, gz + z0],
              [cx, wy + y1, gz + z1],
            ] as Vec3[],
            [nx, 0, 0],
            [40, 40, 46],
            d,
            o,
          );
        }
      }
    }
  }
  return o;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function rotV(v: Vec3, ax: Vec3, ang: number): Vec3 {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const d = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2];
  const cx = ax[1] * v[2] - ax[2] * v[1],
    cy = ax[2] * v[0] - ax[0] * v[2],
    cz = ax[0] * v[1] - ax[1] * v[0];
  return [
    v[0] * c + cx * s + ax[0] * d * (1 - c),
    v[1] * c + cy * s + ax[1] * d * (1 - c),
    v[2] * c + cz * s + ax[2] * d * (1 - c),
  ];
}

function propNose(plane: Plane): Vec3 {
  return [plane.x + plane.F[0] * 5.7, plane.y + plane.F[1] * 5.7, plane.z + plane.F[2] * 5.7];
}

export function buildPropDisc(ctx: MeshCtx, plane: Plane, d: Float32Array, o: number): number {
  const nose = propNose(plane);
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2,
      a1 = ((i + 1) / 12) * Math.PI * 2;
    const p0 = [
      nose[0] + (plane.R[0] * Math.cos(a0) + plane.U[0] * Math.sin(a0)) * 1.9,
      nose[1] + (plane.R[1] * Math.cos(a0) + plane.U[1] * Math.sin(a0)) * 1.9,
      nose[2] + (plane.R[2] * Math.cos(a0) + plane.U[2] * Math.sin(a0)) * 1.9,
    ];
    const p1 = [
      nose[0] + (plane.R[0] * Math.cos(a1) + plane.U[0] * Math.sin(a1)) * 1.9,
      nose[1] + (plane.R[1] * Math.cos(a1) + plane.U[1] * Math.sin(a1)) * 1.9,
      nose[2] + (plane.R[2] * Math.cos(a1) + plane.U[2] * Math.sin(a1)) * 1.9,
    ];
    o = ctx.pushV(d, o, nose[0], nose[1], nose[2], 0.2, 0.2, 0.22, 0.35);
    o = ctx.pushV(d, o, p0[0], p0[1], p0[2], 0.2, 0.2, 0.22, 0.35);
    o = ctx.pushV(d, o, p1[0], p1[1], p1[2], 0.2, 0.2, 0.22, 0.35);
  }
  return o;
}

export function buildPropBlades(ctx: MeshCtx, plane: Plane, d: Float32Array, o: number): number {
  const nose = propNose(plane);
  for (const s of [0, Math.PI]) {
    const a = plane.propAngle + s;
    const dir: Vec3 = [
      plane.R[0] * Math.cos(a) + plane.U[0] * Math.sin(a),
      plane.R[1] * Math.cos(a) + plane.U[1] * Math.sin(a),
      plane.R[2] * Math.cos(a) + plane.U[2] * Math.sin(a),
    ];
    const perp = norm(cross(dir, plane.F));
    const tip = [nose[0] + dir[0] * 2.3, nose[1] + dir[1] * 2.3, nose[2] + dir[2] * 2.3];
    const w0 = 0.16,
      w1 = 0.06;
    const a0 = [nose[0] + perp[0] * w0, nose[1] + perp[1] * w0, nose[2] + perp[2] * w0];
    const a1 = [nose[0] - perp[0] * w0, nose[1] - perp[1] * w0, nose[2] - perp[2] * w0];
    const b0 = [tip[0] + perp[0] * w1, tip[1] + perp[1] * w1, tip[2] + perp[2] * w1];
    const b1 = [tip[0] - perp[0] * w1, tip[1] - perp[1] * w1, tip[2] - perp[2] * w1];
    const col: RGBA = [0.1, 0.1, 0.11, 1];
    o = ctx.pushV(d, o, a0[0], a0[1], a0[2], col[0], col[1], col[2], col[3]);
    o = ctx.pushV(d, o, b0[0], b0[1], b0[2], col[0], col[1], col[2], col[3]);
    o = ctx.pushV(d, o, b1[0], b1[1], b1[2], col[0], col[1], col[2], col[3]);
    o = ctx.pushV(d, o, a0[0], a0[1], a0[2], col[0], col[1], col[2], col[3]);
    o = ctx.pushV(d, o, b1[0], b1[1], b1[2], col[0], col[1], col[2], col[3]);
    o = ctx.pushV(d, o, a1[0], a1[1], a1[2], col[0], col[1], col[2], col[3]);
  }
  return o;
}

export function buildShadow(ctx: MeshCtx, plane: Plane, d: Float32Array, o: number): number {
  const gh = Math.max(plane.groundHeight(), 0);
  const alt = plane.y - gh;
  if (alt > SHADOW_FADE_ALT_M) return o;
  const alpha = SHADOW_ALPHA * (1 - alt / SHADOW_FADE_ALT_M);
  const cy = gh + SHADOW_LIFT;
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2,
      a1 = ((i + 1) / 16) * Math.PI * 2;
    o = ctx.pushV(d, o, plane.x, cy, plane.z, 0, 0, 0, alpha);
    o = ctx.pushV(
      d,
      o,
      plane.x + Math.cos(a0) * SHADOW_RX_M,
      cy,
      plane.z + Math.sin(a0) * SHADOW_RZ_M,
      0,
      0,
      0,
      alpha,
    );
    o = ctx.pushV(
      d,
      o,
      plane.x + Math.cos(a1) * SHADOW_RX_M,
      cy,
      plane.z + Math.sin(a1) * SHADOW_RZ_M,
      0,
      0,
      0,
      alpha,
    );
  }
  return o;
}
