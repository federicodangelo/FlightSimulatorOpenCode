import { type Airport, flattenHeight, placeAirports } from './airport.ts';
import type { Vec2, Vec3 } from './types.ts';

export function hash(x: number, y: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

export function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

export function vnoise(x: number, y: number): number {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const fx = x - ix,
    fy = y - iy;
  const a = hash(ix, iy),
    b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1),
    d = hash(ix + 1, iy + 1);
  const u = smooth(fx),
    v = smooth(fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number): number {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < 5; i++) {
    s += a * vnoise(x * f, y * f);
    f *= 2;
    a *= 0.5;
  }
  return s;
}

export function fbmRidge(x: number, y: number): number {
  let s = 0,
    a = 0.5,
    f = 1,
    n = 0;
  for (let i = 0; i < 5; i++) {
    s += a * (1 - Math.abs(vnoise(x * f, y * f) * 2 - 1));
    n += a;
    f *= 2;
    a *= 0.5;
  }
  return s / n;
}

export class TerrainField {
  ox: number;
  oz: number;
  hscale: number;
  tx: number;
  tz: number;
  airports: Airport[] = [];

  constructor(rand: () => number = Math.random) {
    this.ox = rand() * 4000;
    this.oz = rand() * 4000;
    this.hscale = 0.9 + rand() * 0.3;
    this.tx = rand() * 1000;
    this.tz = rand() * 1000;
    this.airports = placeAirports((x, z) => this.heightRaw(x, z), rand);
  }

  reseed(rand: () => number = Math.random): void {
    this.ox = rand() * 4000;
    this.oz = rand() * 4000;
    this.hscale = 0.9 + rand() * 0.3;
    this.tx = rand() * 1000;
    this.tz = rand() * 1000;
    this.airports = placeAirports((x, z) => this.heightRaw(x, z), rand);
  }

  treeSeed(): Vec2 {
    return [this.tx, this.tz];
  }

  heightRaw(x: number, z: number): number {
    const s = 0.00055;
    const wx = (x + this.ox) * s + 13.7,
      wz = (z + this.oz) * s + 7.3;
    const w1 = fbm(wx * 0.7 + 3.1, wz * 0.7 + 9.7) - 0.5;
    const w2 = fbm(wx * 0.7 + 27.3, wz * 0.7 + 2.9) - 0.5;
    const px = wx + w1 * 0.9,
      pz = wz + w2 * 0.9;
    const cont = fbm(px * 0.45 + 1.3, pz * 0.45 + 5.1);
    const ridge = fbmRidge(px * 1.5 + 40.2, pz * 1.5 + 63.8);
    const detail = fbm(px * 6 + 11.1, pz * 6 + 31.7);
    const mtn = Math.max(0, cont - 0.42) * 2.2;
    return (cont * 260 + ridge * (120 + mtn * 880) + detail * 24 * (0.4 + mtn) - 130) * this.hscale;
  }

  height(x: number, z: number): number {
    return flattenHeight(this.airports, x, z, this.heightRaw(x, z));
  }
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
