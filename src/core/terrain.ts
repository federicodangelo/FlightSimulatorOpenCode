import { type Airport, flattenHeight, placeAirports } from './airport.ts';
import { clamp, fbm, fbmRidge } from './noise.ts';
import type { Vec3 } from './types.ts';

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

// Plain-data snapshot of everything needed to rebuild a bit-identical height
// replica off-thread (workers); noise is imul-integer based, so a replica
// produces the exact same heights for the same (x, z).
export interface TerrainState {
  gen: number;
  seed: number;
  hscale: number;
  treeSeed: number;
  airports: Airport[];
}

export abstract class TerrainField {
  public airports: Airport[] = [];
  public gen = 0;

  public abstract heightRaw(x: number, z: number): number;
  public abstract height(x: number, z: number): number;
  public abstract reseed(rand?: () => number): void;
  public abstract treeSeed(): number;
  public abstract bakeState(): TerrainState;
}

export class TerrainFieldFbm extends TerrainField {
  private seed: number;
  private hscale: number;

  constructor(rand: () => number = Math.random) {
    super();
    this.seed = (rand() * 0x7fffffff) | 0;
    this.hscale = 0.9 + rand() * 0.3;
    this.airports = placeAirports((x, z) => this.heightRaw(x, z), rand);
  }

  public reseed(rand: () => number = Math.random): void {
    this.gen++;
    this.seed = (rand() * 0x7fffffff) | 0;
    this.hscale = 0.9 + rand() * 0.3;
    this.airports = placeAirports((x, z) => this.heightRaw(x, z), rand);
  }

  public treeSeed(): number {
    return this.seed;
  }

  public heightRaw(x: number, z: number): number {
    const s = 0.00055;
    const wx = x * s + 13.7,
      wz = z * s + 7.3;
    const w1 = fbm(wx * 0.7 + 3.1, wz * 0.7 + 9.7, this.seed) - 0.5;
    const w2 = fbm(wx * 0.7 + 27.3, wz * 0.7 + 2.9, this.seed) - 0.5;
    const px = wx + w1 * 0.9,
      pz = wz + w2 * 0.9;
    const cont = fbm(px * 0.45 + 1.3, pz * 0.45 + 5.1, this.seed);
    const ridge = fbmRidge(px * 1.5 + 40.2, pz * 1.5 + 63.8, this.seed);
    const detail = fbm(px * 6 + 11.1, pz * 6 + 31.7, this.seed);
    const mtn = Math.max(0, cont - 0.42) * 2.2;
    return (cont * 260 + ridge * (120 + mtn * 880) + detail * 24 * (0.4 + mtn) - 130) * this.hscale;
  }

  public height(x: number, z: number): number {
    return flattenHeight(this.airports, x, z, this.heightRaw(x, z));
  }

  public bakeState(): TerrainState {
    return {
      gen: this.gen,
      seed: this.seed,
      hscale: this.hscale,
      treeSeed: this.treeSeed(),
      airports: this.airports,
    };
  }

  // Rebuilds a worker-side replica: the throwaway constructor rand is
  // deterministic and every stateful field is then overwritten verbatim, so
  // heights and tree placement match the main-thread field bit-for-bit.
  public static fromState(st: TerrainState): TerrainFieldFbm {
    const f = new TerrainFieldFbm(() => 0.5);
    f.seed = st.seed;
    f.hscale = st.hscale;
    f.airports = st.airports;
    f.gen = st.gen;
    return f;
  }
}
