import { norm } from '../../core/noise.ts';
import type { Vec3 } from '../../core/types.ts';
import type { World } from '../../core/world.ts';

export const TS = 70;
export const VIEW = 6000;
export const TOD_NAMES = ['Day', 'Golden', 'Dusk'];

export let L: Vec3 = norm([0.4, 0.75, 0.3]);
export let AMB = 0.42;
export let FOG: Vec3 = [0.7843, 0.8706, 0.9333];
export let SKY1: Vec3 = [0.247, 0.455, 0.678];
export let SKY2: Vec3 = [0.612, 0.753, 0.863];
export let SKY3: Vec3 = [0.812, 0.878, 0.925];
export let SKY4: Vec3 = [0.875, 0.914, 0.937];
export let SUNT: Vec3 = [1.0, 0.941, 0.784];
export let TINT: Vec3 = [1.0, 1.0, 1.0];

const TODS = [
  {
    L: [0.4, 0.75, 0.3],
    AMB: 0.42,
    FOG: [0.7843, 0.8706, 0.9333],
    SKY: [
      [0.247, 0.455, 0.678],
      [0.612, 0.753, 0.863],
      [0.812, 0.878, 0.925],
      [0.875, 0.914, 0.937],
    ],
    SUNT: [1.0, 0.941, 0.784],
    TINT: [1.0, 1.0, 1.0],
  },
  {
    L: [0.88, 0.3, 0.2],
    AMB: 0.4,
    FOG: [0.9, 0.76, 0.6],
    SKY: [
      [0.3, 0.42, 0.62],
      [0.62, 0.55, 0.6],
      [0.92, 0.66, 0.45],
      [0.98, 0.74, 0.5],
    ],
    SUNT: [1.0, 0.72, 0.45],
    TINT: [1.0, 0.88, 0.78],
  },
  {
    L: [0.92, 0.13, 0.12],
    AMB: 0.3,
    FOG: [0.52, 0.47, 0.6],
    SKY: [
      [0.09, 0.12, 0.26],
      [0.22, 0.2, 0.38],
      [0.55, 0.32, 0.38],
      [0.75, 0.42, 0.38],
    ],
    SUNT: [1.0, 0.55, 0.35],
    TINT: [0.85, 0.72, 0.8],
  },
];

export function setTod(t: number) {
  const d = TODS[t] ?? TODS[0];
  L = norm(d.L as Vec3);
  AMB = d.AMB;
  FOG = d.FOG as Vec3;
  SKY1 = d.SKY[0] as Vec3;
  SKY2 = d.SKY[1] as Vec3;
  SKY3 = d.SKY[2] as Vec3;
  SKY4 = d.SKY[3] as Vec3;
  SUNT = d.SUNT as Vec3;
  TINT = d.TINT as Vec3;
}

export function shadowFactor(world: World, x: number, z: number): number {
  const cx = Math.floor(x / 512),
    cz = Math.floor(z / 512);
  let f = 1;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const list = world.shadowCells.get((cx + i) * 8192 + (cz + j));
      if (!list) continue;
      for (const idx of list) {
        const ccx = world.shadowCircles[idx * 3],
          ccz = world.shadowCircles[idx * 3 + 1],
          r = world.shadowCircles[idx * 3 + 2];
        const dx = x - ccx,
          dz = z - ccz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          const s = 0.72 + 0.28 * (Math.sqrt(d2) / r);
          if (s < f) f = s;
        }
      }
    }
  return f;
}

export function gridAxis(c: number, view: number, ts: number): Float32Array {
  const q = Math.round(c / (ts * 4)) * (ts * 4);
  const rings: [number, number][] = [
    [1400, ts],
    [3080, ts * 2],
    [view, ts * 4],
  ];
  const pts = [q];
  let prev = q;
  for (const [R, s] of rings) {
    let p = Math.floor(prev / s) * s + s;
    const lim = q + R;
    while (p <= lim) {
      pts.push(p);
      prev = p;
      p += s;
    }
  }
  const pos = new Float32Array(pts.length * 2 - 1);
  let n = 0;
  for (let i = pts.length - 1; i >= 1; i--) pos[n++] = 2 * q - pts[i];
  for (let i = 0; i < pts.length; i++) pos[n++] = pts[i];
  return pos;
}

export function makeShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
  return s;
}

export function makeProgram(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, makeShader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, makeShader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
  return p;
}

export function frustumPlanes(view: Float32Array, proj: Float32Array): Float32Array {
  const m = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      m[c * 4 + r] =
        proj[r] * view[c * 4] +
        proj[4 + r] * view[c * 4 + 1] +
        proj[8 + r] * view[c * 4 + 2] +
        proj[12 + r] * view[c * 4 + 3];
  const pl = new Float32Array(24);
  const rows = [
    [3, 0, 1],
    [3, 0, -1],
    [3, 1, 1],
    [3, 1, -1],
    [3, 2, 1],
    [3, 2, -1],
  ];
  for (let i = 0; i < 6; i++) {
    const [ra, rb, s] = rows[i];
    let a = m[ra] + s * m[rb],
      b = m[4 + ra] + s * m[4 + rb],
      c = m[8 + ra] + s * m[8 + rb],
      d = m[12 + ra] + s * m[12 + rb];
    const l = Math.hypot(a, b, c) || 1;
    a /= l;
    b /= l;
    c /= l;
    d /= l;
    pl[i * 4] = a;
    pl[i * 4 + 1] = b;
    pl[i * 4 + 2] = c;
    pl[i * 4 + 3] = d;
  }
  return pl;
}

export function quadVisible(
  pl: Float32Array,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number,
): boolean {
  for (let i = 0; i < 6; i++) {
    const a = pl[i * 4],
      b = pl[i * 4 + 1],
      c = pl[i * 4 + 2],
      d = pl[i * 4 + 3];
    if (
      a * x0 + b * y0 + c * z0 + d < 0 &&
      a * x1 + b * y1 + c * z1 + d < 0 &&
      a * x2 + b * y2 + c * z2 + d < 0 &&
      a * x3 + b * y3 + c * z3 + d < 0
    )
      return false;
  }
  return true;
}

export interface MeshCtx {
  pushV(
    d: Float32Array,
    o: number,
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
    a: number,
  ): number;
  pushS(
    d: Float32Array,
    o: number,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    a: number,
  ): number;
  fogT(d: number): number;
  R: Vec3;
  U: Vec3;
  F: Vec3;
}
