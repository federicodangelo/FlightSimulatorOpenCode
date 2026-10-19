import { Plane } from '../src/core/plane.ts';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import type { Vec2, Vec3 } from '../src/core/types.ts';
import { World } from '../src/core/world.ts';
import { Env } from '../src/render/env.ts';
import type { MeshCtx } from '../src/render/mesh/common.ts';

export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const flat = (): number => 0;

export function makeWorld(seed = 1, ringsEnabled = true): World {
  const rand = lcg(seed);
  const plane = new Plane(flat);
  return new World(plane, new TerrainFieldFbm(rand), rand, ringsEnabled);
}

export class FakeCtx implements MeshCtx {
  public env = new Env();
  public wind: Vec2 = [0, 0];
  public R: Vec3 = [1, 0, 0];
  public U: Vec3 = [0, 1, 0];
  public F: Vec3 = [0, 0, 1];

  public fogT(d: number): number {
    return Math.min(1, d / 6000);
  }

  public pushV(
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
    if (o + 7 > d.length) throw new Error('vertex buffer overflow');
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = r;
    d[o + 4] = g;
    d[o + 5] = b;
    d[o + 6] = a;
    return o + 7;
  }

  public pushS(
    d: Float32Array,
    o: number,
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    a: number,
  ): number {
    if (o + 6 > d.length) throw new Error('sprite buffer overflow');
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = u;
    d[o + 4] = v;
    d[o + 5] = a;
    return o + 6;
  }
}

export function allVisiblePlanes(): Float32Array {
  const pl = new Float32Array(24);
  const b = 1e9;
  const ns: Vec3[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (let i = 0; i < 6; i++) {
    pl[i * 4] = ns[i][0];
    pl[i * 4 + 1] = ns[i][1];
    pl[i * 4 + 2] = ns[i][2];
    pl[i * 4 + 3] = b;
  }
  return pl;
}

export function allFinite(d: Float32Array, n: number): boolean {
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(d[i])) return false;
  }
  return true;
}
