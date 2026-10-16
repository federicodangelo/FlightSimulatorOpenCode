import { norm } from '../noise.ts';
import type { Vec3 } from '../types.ts';

export const TS = 70;
export const VIEW = 2000;
export const L: Vec3 = norm([0.4, 0.75, 0.3]);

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
