import { clamp, fbm } from './noise.ts';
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

export function waterColor(x: number, z: number, time: number): Vec3 {
  const s = Math.sin(time * 1.2 + x * 0.09 + z * 0.07);
  return [38 + 14 * s, 92 + 18 * s, 160 + 22 * s];
}
