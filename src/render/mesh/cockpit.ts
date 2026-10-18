import { cross, dot, norm } from '../../core/noise.ts';
import type { Plane } from '../../core/plane.ts';
import type { Vec3 } from '../../core/types.ts';
import type { MeshCtx } from './common.ts';

const PANEL: Vec3 = [46, 48, 54];
const GLARE: Vec3 = [26, 28, 33];
const FRAME: Vec3 = [22, 24, 29];
const BEZEL: Vec3 = [18, 18, 22];
const FACE: Vec3 = [222, 226, 230];
const TICK: Vec3 = [40, 42, 46];
const NEEDLE: Vec3 = [222, 44, 44];
const SKY: Vec3 = [92, 152, 222];
const GND: Vec3 = [142, 96, 56];

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function pt(cx: number, cy: number, cz: number, a: number, r: number, w: number): Vec3[] {
  const sa = Math.sin(a),
    ca = Math.cos(a);
  return [
    [cx + sa * r - ca * w, cy + ca * r + sa * w, cz],
    [cx + sa * r + ca * w, cy + ca * r - sa * w, cz],
  ];
}

function poly(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  plane: Plane,
  pts: Vec3[],
  col: Vec3,
): number {
  const n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
  const nw: Vec3 = [
    plane.R[0] * n[0] + plane.U[0] * n[1] + plane.F[0] * n[2],
    plane.R[1] * n[0] + plane.U[1] * n[1] + plane.F[1] * n[2],
    plane.R[2] * n[0] + plane.U[2] * n[1] + plane.F[2] * n[2],
  ];
  const sh = 0.55 + 0.45 * Math.abs(dot(nw, ctx.env.L));
  const w = pts.map(
    (p) =>
      [
        plane.x + plane.R[0] * p[0] + plane.U[0] * p[1] + plane.F[0] * p[2],
        plane.y + plane.R[1] * p[0] + plane.U[1] * p[1] + plane.F[1] * p[2],
        plane.z + plane.R[2] * p[0] + plane.U[2] * p[1] + plane.F[2] * p[2],
      ] as Vec3,
  );
  for (let i = 1; i < w.length - 1; i++) {
    for (const p of [w[0], w[i], w[i + 1]]) {
      o = ctx.pushV(
        d,
        o,
        p[0],
        p[1],
        p[2],
        (col[0] * sh) / 255,
        (col[1] * sh) / 255,
        (col[2] * sh) / 255,
        1,
      );
    }
  }
  return o;
}

function clipHalf(p: Vec3[], nx: number, ny: number, cx: number, cy: number, keep: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    const da = (a[0] - cx) * nx + (a[1] - cy) * ny,
      db = (b[0] - cx) * nx + (b[1] - cy) * ny;
    const sa = da * keep >= 0,
      sb = db * keep >= 0;
    if (sa) out.push(a);
    if (sa !== sb) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2]]);
    }
  }
  return out;
}

function octagon(cx: number, cy: number, cz: number, r: number): Vec3[] {
  const v: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    v.push([cx + Math.sin(a) * r, cy + Math.cos(a) * r, cz]);
  }
  return v;
}

function gauge(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  plane: Plane,
  cx: number,
  cy: number,
  cz: number,
  r: number,
): number {
  const outer = octagon(cx, cy, cz, r * 1.22);
  const inner = octagon(cx, cy, cz, r);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    o = poly(ctx, d, o, plane, [outer[i], outer[j], inner[j], inner[i]], BEZEL);
  }
  for (let i = 1; i < 7; i++) o = poly(ctx, d, o, plane, [inner[0], inner[i], inner[i + 1]], FACE);
  return o;
}

function needle(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  plane: Plane,
  cx: number,
  cy: number,
  cz: number,
  a: number,
  len: number,
  col: Vec3,
): number {
  const sa = Math.sin(a),
    ca = Math.cos(a);
  return poly(
    ctx,
    d,
    o,
    plane,
    [
      [cx + sa * len, cy + ca * len, cz],
      [cx - ca * 0.014 - sa * 0.012, cy + sa * 0.014 - ca * 0.012, cz],
      [cx + ca * 0.014 - sa * 0.012, cy - sa * 0.014 - ca * 0.012, cz],
    ],
    col,
  );
}

export function buildCockpit(ctx: MeshCtx, plane: Plane, d: Float32Array, o: number): number {
  const z = 3.6;
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [-0.55, -0.05, z],
      [0.55, -0.05, z],
      [0.55, 0.6, z],
      [-0.55, 0.6, z],
    ],
    PANEL,
  );
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [-0.55, 0.6, z],
      [0.55, 0.6, z],
      [0.55, 0.52, z + 0.22],
      [-0.55, 0.52, z + 0.22],
    ],
    GLARE,
  );
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [-0.55, 1.34, 3.95],
      [0.55, 1.34, 3.95],
      [0.55, 1.5, 4.15],
      [-0.55, 1.5, 4.15],
    ],
    FRAME,
  );
  for (const s of [1, -1]) {
    o = poly(
      ctx,
      d,
      o,
      plane,
      [
        [s * 0.48, 0.6, 3.9],
        [s * 0.54, 0.6, 3.9],
        [s * 0.54, 1.42, 4.05],
        [s * 0.48, 1.42, 4.05],
      ],
      FRAME,
    );
  }

  const gz = z - 0.05;
  const fz = gz - 0.02;
  const nz = gz - 0.04;
  for (const gx of [-0.3, 0, 0.3]) o = gauge(ctx, d, o, plane, gx, 0.42, gz, 0.115);
  o = gauge(ctx, d, o, plane, 0, 0.14, gz, 0.085);
  o = gauge(ctx, d, o, plane, 0.3, 0.14, gz, 0.085);

  const av = Math.min(1, Math.max(0, plane.v / 130));
  o = needle(ctx, d, o, plane, -0.3, 0.42, nz, av * 4.2 - 2.1, 0.095, NEEDLE);
  for (let i = 0; i <= 4; i++) {
    const a = -2.1 + (i / 4) * 4.2;
    const q = pt(-0.3, 0.42, fz, a, 0.088, 0.004);
    const q2 = pt(-0.3, 0.42, fz, a, 0.07, 0.004);
    o = poly(ctx, d, o, plane, [q[0], q[1], q2[1], q2[0]], TICK);
  }

  const ay = ((plane.y % 4000) + 4000) % 4000;
  o = needle(ctx, d, o, plane, 0.3, 0.42, fz, (ay / 4000) * Math.PI * 2, 0.095, TICK);
  o = needle(ctx, d, o, plane, 0.3, 0.42, nz, ((ay % 400) / 400) * Math.PI * 2, 0.06, NEEDLE);

  const roll = Math.max(-1.2, Math.min(1.2, plane.roll));
  const pitch = Math.max(-0.35, Math.min(0.35, plane.pitch)) * 0.06;
  const ha = roll;
  const sa = Math.sin(ha),
    ca = Math.cos(ha);
  const hcy = 0.42 - pitch;
  const face = octagon(0, 0.42, fz, 0.115);
  const sky = clipHalf(face, sa, ca, 0, hcy, 1);
  const gnd = clipHalf(face, sa, ca, 0, hcy, -1);
  if (sky.length >= 3) o = poly(ctx, d, o, plane, sky, SKY);
  if (gnd.length >= 3) o = poly(ctx, d, o, plane, gnd, GND);
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [-0.07, 0.42, nz],
      [-0.02, 0.42, nz],
      [-0.02, 0.405, nz],
      [-0.05, 0.405, nz],
      [-0.08, 0.405, nz],
      [-0.08, 0.42, nz],
    ],
    NEEDLE,
  );
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [0.02, 0.42, nz],
      [0.07, 0.42, nz],
      [0.07, 0.405, nz],
      [0.05, 0.405, nz],
      [0.02, 0.405, nz],
    ],
    NEEDLE,
  );

  const ff = Math.min(1, Math.max(0, plane.fuelFrac));
  o = needle(ctx, d, o, plane, 0.3, 0.14, nz, ff * 4.2 - 2.1, 0.07, NEEDLE);
  for (let i = 0; i <= 4; i++) {
    const a = -2.1 + (i / 4) * 4.2;
    const q = pt(0.3, 0.14, fz, a, 0.07, 0.004);
    const q2 = pt(0.3, 0.14, fz, a, 0.055, 0.004);
    o = poly(ctx, d, o, plane, [q[0], q[1], q2[1], q2[0]], TICK);
  }

  const yaw = ((plane.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - yaw;
    const big = i % 3 === 0;
    const q = pt(0, 0.14, fz, a, 0.07, big ? 0.005 : 0.003);
    const q2 = pt(0, 0.14, fz, a, big ? 0.05 : 0.06, big ? 0.005 : 0.003);
    o = poly(ctx, d, o, plane, [q[0], q[1], q2[1], q2[0]], i === 0 ? NEEDLE : TICK);
  }
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [-0.008, 0.225, nz],
      [0.008, 0.225, nz],
      [0, 0.205, nz],
    ],
    NEEDLE,
  );

  const lit = plane.gear > 0.5;
  for (let i = 0; i < 3; i++) {
    const lx = -0.3 + i * 0.1;
    o = poly(
      ctx,
      d,
      o,
      plane,
      [
        [lx - 0.02, 0.05, gz],
        [lx + 0.02, 0.05, gz],
        [lx + 0.02, 0.09, gz],
        [lx - 0.02, 0.09, gz],
      ],
      lit ? [240, 70, 70] : [70, 26, 26],
    );
  }
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [0.06, 0.05, gz],
      [0.34, 0.05, gz],
      [0.34, 0.075, gz],
      [0.06, 0.075, gz],
    ],
    [30, 32, 36],
  );
  if (plane.flap > 0.03)
    o = poly(
      ctx,
      d,
      o,
      plane,
      [
        [0.06, 0.05, nz],
        [0.06 + 0.28 * plane.flap, 0.05, nz],
        [0.06 + 0.28 * plane.flap, 0.075, nz],
        [0.06, 0.075, nz],
      ],
      [80, 210, 110],
    );

  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [0.46, 0.08, gz],
      [0.5, 0.08, gz],
      [0.5, 0.5, gz],
      [0.46, 0.5, gz],
    ],
    [28, 30, 34],
  );
  o = poly(
    ctx,
    d,
    o,
    plane,
    [
      [0.455, 0.08 + plane.throttle * 0.34, nz],
      [0.515, 0.08 + plane.throttle * 0.34, nz],
      [0.515, 0.14 + plane.throttle * 0.34, nz],
      [0.455, 0.14 + plane.throttle * 0.34, nz],
    ],
    [200, 204, 210],
  );
  return o;
}
