import type { Matrix4, Vec2, Vec3 } from '../../core/types.ts';
import type { Weather } from '../../core/weather.ts';
import type { World } from '../../core/world.ts';
import type { Env } from '../env.ts';

export const TS = 70;
export const VIEW = 6000;
export const CHUNK_CELLS = 16;

export function shadowFactorWeather(weather: Weather, x: number, z: number): number {
  const cloud = weather.fieldAt(x, z, 'cloud');
  const rain = weather.fieldAt(x, z, 'rain');
  const storm = weather.fieldAt(x, z, 'storm');
  const cover = Math.min(1, cloud * 0.45 + rain * 0.35 + storm * 0.75);
  return 1 - 0.28 * cover;
}

export function shadowFactor(world: World, x: number, z: number): number {
  return shadowFactorWeather(world.weather, x, z);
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

export function frustumPlanes(view: Matrix4, proj: Matrix4): Float32Array {
  const m: Matrix4 = new Float32Array(16);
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

export function aBoxVisible(
  pl: Float32Array,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): boolean {
  for (let i = 0; i < 6; i++) {
    const a = pl[i * 4],
      b = pl[i * 4 + 1],
      c = pl[i * 4 + 2],
      d = pl[i * 4 + 3];
    let allOut = true;
    for (let cn = 0; cn < 8 && allOut; cn++) {
      const x = cn & 1 ? x1 : x0,
        y = cn & 2 ? y1 : y0,
        z = cn & 4 ? z1 : z0;
      if (a * x + b * y + c * z + d >= 0) allOut = false;
    }
    if (allOut) return false;
  }
  return true;
}

// Conservative "fully inside" test: the box corner closest to each plane
// (along the plane normal) must still be on the inside. True => every point
// of the box passes the frustum, so its quads need no per-quad test.
export function boxInside(
  pl: Float32Array,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): boolean {
  for (let i = 0; i < 6; i++) {
    const a = pl[i * 4],
      b = pl[i * 4 + 1],
      c = pl[i * 4 + 2],
      d = pl[i * 4 + 3];
    const nx = a >= 0 ? x0 : x1,
      ny = b >= 0 ? y0 : y1,
      nz = c >= 0 ? z0 : z1;
    if (a * nx + b * ny + c * nz + d < 0) return false;
  }
  return true;
}

/**
 * Append one interleaved vertex (x, y, z, r, g, b, a = 7 floats) at offset o
 * and return the next offset. A buffer that cannot hold the record drops it and
 * returns o untouched: callers chain `o = pushV(...)`, so advancing past a
 * dropped vertex would reassemble every following triangle from the wrong
 * vertices, and throwing would take the frame (or a bake worker) down over one
 * full batch.
 */
export function pushVertex(
  d: Float32Array,
  o: number,
  x: number,
  y: number,
  z: number,
  r: number,
  g: number,
  b: number,
  a: number,
): number {
  if (o + 7 > d.length) return o;
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = z;
  d[o + 3] = r;
  d[o + 4] = g;
  d[o + 5] = b;
  d[o + 6] = a;
  return o + 7;
}

/** Same drop-instead-of-throw rule for a sprite record (x, y, z, u, v, a). */
export function pushSprite(
  d: Float32Array,
  o: number,
  x: number,
  y: number,
  z: number,
  u: number,
  v: number,
  a: number,
): number {
  if (o + 6 > d.length) return o;
  d[o] = x;
  d[o + 1] = y;
  d[o + 2] = z;
  d[o + 3] = u;
  d[o + 4] = v;
  d[o + 5] = a;
  return o + 6;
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
  env: Env;
  wind: Vec2;
  R: Vec3;
  U: Vec3;
  F: Vec3;
}
