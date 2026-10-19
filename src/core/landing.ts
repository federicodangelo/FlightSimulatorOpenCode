import { type Airport, onRunway, rwyLocal } from './airport.ts';
import type { Plane } from './plane.ts';

export interface Touchdown {
  airport: Airport;
  along: number;
  offset: number;
  speed: number;
  sink: number;
  bank: number;
}

export type Grade = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export interface LandingResult {
  grade: Grade;
  pts: number;
  crash: boolean;
  speed: number;
  sink: number;
  offset: number;
  along: number;
  bank: number;
}

export const LANDING_PTS: Record<Grade, number> = {
  A: 1000,
  B: 700,
  C: 450,
  D: 250,
  E: 100,
  F: 0,
};

export function detectTouchdown(plane: Plane, airports: Airport[]): Touchdown | null {
  for (const a of airports) {
    if (!onRunway(a, plane.x, plane.z, 6)) continue;
    if (plane.y - a.padH > 3) continue;
    const [along, offset] = rwyLocal(a, plane.x, plane.z);
    return {
      airport: a,
      along,
      offset,
      speed: plane.v,
      sink: Math.max(0, -plane.vy),
      bank: plane.roll,
    };
  }
  return null;
}

export function gradeLanding(t: Touchdown): LandingResult {
  const base = {
    speed: t.speed,
    sink: t.sink,
    offset: t.offset,
    along: t.along,
    bank: t.bank,
  };
  if (t.sink > 6.5 || t.speed > 110 || Math.abs(t.bank) > 0.6 || Math.abs(t.offset) > 24)
    return { grade: 'F', pts: 0, crash: true, ...base };

  let pen = 0;
  if (t.speed < 45) pen += 2;
  else if (t.speed > 105) pen += 4;
  else if (t.speed > 85) pen += 2;
  if (t.sink > 5) pen += 4;
  else if (t.sink > 3.5) pen += 2;
  else if (t.sink > 2) pen += 1;
  const ao = Math.abs(t.offset);
  if (ao > 15) pen += 3;
  else if (ao > 8) pen += 2;
  else if (ao > 3) pen += 1;
  const aa = Math.abs(t.along);
  if (aa > t.airport.len / 3) pen += 3;
  else if (aa > t.airport.len / 6) pen += 1;
  const ab = Math.abs(t.bank);
  if (ab > 0.3) pen += 2;
  else if (ab > 0.12) pen += 1;

  const grade: Grade = pen === 0 ? 'A' : pen <= 2 ? 'B' : pen <= 4 ? 'C' : pen <= 6 ? 'D' : 'E';
  return { grade, pts: LANDING_PTS[grade], crash: false, ...base };
}

export class PatternTracker {
  public leg = 0;

  public reset(): void {
    this.leg = 0;
  }

  public update(a: Airport, x: number, z: number, yaw: number): number {
    const [along, lat] = rwyLocal(a, x, z);
    const d = Math.atan2(Math.sin(yaw - a.hdg), Math.cos(yaw - a.hdg));
    const al = Math.abs(lat);
    if (
      this.leg === 0 &&
      Math.abs(Math.abs(d) - Math.PI) < 0.7 &&
      al > 150 &&
      al < 600 &&
      Math.abs(along) < a.len
    ) {
      this.leg = 1;
      return 50;
    }
    if (
      this.leg === 1 &&
      Math.abs(Math.abs(d) - Math.PI / 2) < 0.7 &&
      al > 150 &&
      al < 800 &&
      Math.abs(along) < a.len / 2 + 400
    ) {
      this.leg = 2;
      return 50;
    }
    if (
      this.leg === 2 &&
      Math.abs(d) < 0.45 &&
      al < 300 &&
      along < -a.len / 2 - 200 &&
      along > -a.len / 2 - 2600
    ) {
      this.leg = 3;
      return 150;
    }
    return 0;
  }
}
