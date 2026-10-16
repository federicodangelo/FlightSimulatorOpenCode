import { norm } from '../noise.ts';
import type { Vec3 } from '../types.ts';

export const TS = 70;
export const VIEW = 6000;
export const L: Vec3 = norm([0.4, 0.75, 0.3]);

export function gridAxis(c: number, view: number, ts: number): Float32Array {
  const q = Math.round(c / ts) * ts;
  const off = [0];
  let d = 0;
  while (d < view) {
    const f = d / view;
    d += ts * Math.max(1, Math.round(1 + 3 * f * f));
    off.push(d);
  }
  const pos = new Float32Array(off.length * 2 - 1);
  let n = 0;
  for (let i = off.length - 1; i >= 1; i--) pos[n++] = q - off[i];
  pos[n++] = q;
  for (let i = 1; i < off.length; i++) pos[n++] = q + off[i];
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
