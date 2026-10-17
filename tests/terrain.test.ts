import { describe, expect, test } from 'bun:test';
import { fbm } from '../src/core/noise.ts';
import { terrainColor, waterDeep, waterShallow } from '../src/core/terrain.ts';

const vary = (x: number, z: number) => 0.88 + 0.24 * fbm(x * 0.03 + 5, z * 0.03 + 9);

describe('waterDeep / waterShallow', () => {
  test('fixed palette constants', () => {
    expect(waterDeep()).toEqual([22, 62, 122]);
    expect(waterShallow()).toEqual([58, 132, 178]);
  });
});

describe('terrainColor', () => {
  test('deterministic for identical inputs', () => {
    expect(terrainColor(120, 0.7, 33, -45, 0.2)).toEqual(terrainColor(120, 0.7, 33, -45, 0.2));
  });

  test('band start h=0 gives sand color', () => {
    const v = vary(0, 0);
    expect(terrainColor(0, 1, 0, 0)).toEqual([196 * v, 186 * v, 130 * v]);
  });

  test('band boundary h=30 gives grass color', () => {
    const v = vary(10, 20);
    expect(terrainColor(30, 1, 10, 20)).toEqual([88 * v, 152 * v, 72 * v]);
  });

  test('mid-band height interpolates between bands', () => {
    const v = vary(5, 5);
    const h = 105;
    const t = (105 - 30) / (180 - 30);
    const r = 88 + (60 - 88) * t;
    const g = 152 + (120 - 152) * t;
    const b = 72 + (60 - 72) * t;
    expect(terrainColor(h, 1, 5, 5)).toEqual([r * v, g * v, b * v]);
  });

  test('above the top band clamps to snow color', () => {
    const v = vary(0, 0);
    expect(terrainColor(1000, 1, 0, 0)).toEqual([240 * v, 240 * v, 246 * v]);
  });

  test('below zero clamps to sand color', () => {
    const v = vary(0, 0);
    expect(terrainColor(-50, 1, 0, 0)).toEqual([196 * v, 186 * v, 130 * v]);
  });

  test('steep slope blends 80% toward rock gray', () => {
    const v = vary(10, 20);
    const rock = 0.8;
    const r = 88 * (1 - rock) + 118 * rock;
    const g = 152 * (1 - rock) + 104 * rock;
    const b = 72 * (1 - rock) + 90 * rock;
    expect(terrainColor(30, 1, 10, 20, 1)).toEqual([r * v, g * v, b * v]);
  });

  test('flat slope adds no rock', () => {
    expect(terrainColor(30, 1, 10, 20, 0.3)).toEqual(terrainColor(30, 1, 10, 20, 0));
  });

  test('shade scales output linearly', () => {
    const a = terrainColor(200, 1, 7, 8);
    const b = terrainColor(200, 0.5, 7, 8);
    expect(b[0]).toBeCloseTo(a[0] * 0.5, 10);
    expect(b[1]).toBeCloseTo(a[1] * 0.5, 10);
    expect(b[2]).toBeCloseTo(a[2] * 0.5, 10);
  });

  test('stays within color range over sampled grid', () => {
    for (let h = -100; h <= 900; h += 50) {
      for (let x = -500; x <= 500; x += 250) {
        const c = terrainColor(h, 0.4, x, 3, 0.5);
        for (const v of c) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(256);
        }
      }
    }
  });
});
