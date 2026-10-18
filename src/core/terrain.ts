import { type Airport, flattenHeight, placeAirports } from './airport.ts';
import { clamp, fbm, fbmRidge } from './noise.ts';
import type { Vec2, Vec3 } from './types.ts';

const BANDS: [number, [number, number, number]][] = [
  [0, [196, 186, 130]],
  [30, [88, 152, 72]],
  [180, [60, 120, 60]],
  [340, [46, 96, 54]],
  [520, [112, 110, 100]],
  [680, [142, 142, 140]],
  [780, [240, 240, 246]],
];

export function terrainColor(h: number, shade: number, x: number, z: number, slope = 0): Vec3 {
  let c0 = BANDS[0],
    c1 = BANDS[BANDS.length - 1];
  for (let i = 0; i < BANDS.length - 1; i++) {
    if (h >= BANDS[i][0] && h <= BANDS[i + 1][0]) {
      c0 = BANDS[i];
      c1 = BANDS[i + 1];
      break;
    }
  }
  const t = clamp((h - c0[0]) / (c1[0] - c0[0] || 1), 0, 1);
  const rock = clamp((slope - 0.3) / 0.35, 0, 1) * 0.8;
  const vary = 0.88 + 0.24 * fbm(x * 0.03 + 5, z * 0.03 + 9);
  const mix = (i: number) =>
    (c0[1][i] + (c1[1][i] - c0[1][i]) * t) * (1 - rock) + (118 - 14 * i) * rock;
  return [mix(0) * shade * vary, mix(1) * shade * vary, mix(2) * shade * vary];
}

export function waterDeep(): Vec3 {
  return [22, 62, 122];
}

export function waterShallow(): Vec3 {
  return [58, 132, 178];
}

export abstract class TerrainField {
  airports: Airport[] = [];

  abstract heightRaw(x: number, z: number): number;
  abstract height(x: number, z: number): number;
  abstract reseed(rand?: () => number): void;
  abstract treeSeed(): Vec2;
}

export class TerrainFieldFbm extends TerrainField {
  ox: number;
  oz: number;
  hscale: number;
  tx: number;
  tz: number;

  constructor(rand: () => number = Math.random) {
    super();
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
