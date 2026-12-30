import { norm } from '../core/noise.ts';
import type { Vec3 } from '../core/types.ts';

export const TOD_NAMES = ['Day', 'Golden', 'Dusk'];
export const VIS_NAMES = ['Clear', 'Hazy', 'Overcast'];
const VIS_MUL = [1, 1.5, 2.2];

export interface Palette {
  L: Vec3;
  AMB: number;
  FOG: Vec3;
  SKY: [Vec3, Vec3, Vec3, Vec3];
  SUNT: Vec3;
  TINT: Vec3;
}

const TODS: Palette[] = [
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

const cp = (v: Vec3): Vec3 => [v[0], v[1], v[2]];

export class Env {
  public L: Vec3;
  public AMB: number;
  public FOG: Vec3;
  public SKY1: Vec3;
  public SKY2: Vec3;
  public SKY3: Vec3;
  public SKY4: Vec3;
  public SUNT: Vec3;
  public TINT: Vec3;
  public visMul = 1;

  constructor(tod = 0) {
    const d = TODS[tod] ?? TODS[0];
    // Copies, never the TODS arrays themselves: TODS is module-level and shared
    // by every Env, so a caller that scaled FOG or TINT in place would silently
    // repaint every other palette switch and every other scene.
    this.L = norm(d.L);
    this.AMB = d.AMB;
    this.FOG = cp(d.FOG);
    this.SKY1 = cp(d.SKY[0]);
    this.SKY2 = cp(d.SKY[1]);
    this.SKY3 = cp(d.SKY[2]);
    this.SKY4 = cp(d.SKY[3]);
    this.SUNT = cp(d.SUNT);
    this.TINT = cp(d.TINT);
  }

  public setTod(t: number): void {
    const d = TODS[t] ?? TODS[0];
    this.L = norm(d.L);
    this.AMB = d.AMB;
    this.FOG = cp(d.FOG);
    this.SKY1 = cp(d.SKY[0]);
    this.SKY2 = cp(d.SKY[1]);
    this.SKY3 = cp(d.SKY[2]);
    this.SKY4 = cp(d.SKY[3]);
    this.SUNT = cp(d.SUNT);
    this.TINT = cp(d.TINT);
  }

  public setVis(v: number): void {
    this.visMul = VIS_MUL[v] ?? 1;
  }
}
