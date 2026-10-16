import { norm } from '../noise.ts';
import type { Vec3 } from '../types.ts';

export const TS = 70;
export const VIEW = 3000;
export const L: Vec3 = norm([0.4, 0.75, 0.3]);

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
  fogCol(rgb: Vec3, d: number): Vec3;
  R: Vec3;
  U: Vec3;
  F: Vec3;
}
