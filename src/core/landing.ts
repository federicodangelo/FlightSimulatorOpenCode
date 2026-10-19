import { type Airport, onRunway, rwyLocal } from './airport.ts';
import { CRASH_BANK, CRASH_SINK, STRIP_MARGIN_M } from './ground.ts';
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

const TOUCHDOWN_ALT_M = 3;
const SPEED_FOUL_MS = 110;
const OFFSET_FOUL_M = 24;
const SPEED_SLUGGISH = 45;
const SPEED_SOFT_MAX = 85;
const SPEED_FIRM_MAX = 105;
const SINK_SOFT = 2;
const SINK_FIRM = 3.5;
const SINK_HARD = 5;
const OFFSET_TIGHT_M = 3;
const OFFSET_FAIR_M = 8;
const OFFSET_WIDE_M = 15;
const BANK_CAREFUL = 0.12;
const BANK_LOOSE = 0.3;
const PEN_MINOR = 1;
const PEN_MODERATE = 2;
const PEN_MAJOR = 3;
const PEN_SEVERE = 4;
const GRADE_B_PEN = 2;
const GRADE_C_PEN = 4;
const GRADE_D_PEN = 6;

export function detectTouchdown(plane: Plane, airports: Airport[]): Touchdown | null {
  for (const a of airports) {
    if (!onRunway(a, plane.x, plane.z, STRIP_MARGIN_M)) continue;
    if (plane.y - a.padH > TOUCHDOWN_ALT_M) continue;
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
  if (
    t.sink > CRASH_SINK ||
    t.speed > SPEED_FOUL_MS ||
    Math.abs(t.bank) > CRASH_BANK ||
    Math.abs(t.offset) > OFFSET_FOUL_M
  )
    return { grade: 'F', pts: 0, crash: true, ...base };

  let pen = 0;
  if (t.speed < SPEED_SLUGGISH) pen += PEN_MODERATE;
  else if (t.speed > SPEED_FIRM_MAX) pen += PEN_SEVERE;
  else if (t.speed > SPEED_SOFT_MAX) pen += PEN_MODERATE;
  if (t.sink > SINK_HARD) pen += PEN_SEVERE;
  else if (t.sink > SINK_FIRM) pen += PEN_MODERATE;
  else if (t.sink > SINK_SOFT) pen += PEN_MINOR;
  const ao = Math.abs(t.offset);
  if (ao > OFFSET_WIDE_M) pen += PEN_MAJOR;
  else if (ao > OFFSET_FAIR_M) pen += PEN_MODERATE;
  else if (ao > OFFSET_TIGHT_M) pen += PEN_MINOR;
  const aa = Math.abs(t.along);
  if (aa > t.airport.len / 3) pen += PEN_MAJOR;
  else if (aa > t.airport.len / 6) pen += PEN_MINOR;
  const ab = Math.abs(t.bank);
  if (ab > BANK_LOOSE) pen += PEN_MODERATE;
  else if (ab > BANK_CAREFUL) pen += PEN_MINOR;

  const grade: Grade =
    pen === 0
      ? 'A'
      : pen <= GRADE_B_PEN
        ? 'B'
        : pen <= GRADE_C_PEN
          ? 'C'
          : pen <= GRADE_D_PEN
            ? 'D'
            : 'E';
  return { grade, pts: LANDING_PTS[grade], crash: false, ...base };
}

const PATTERN_HEADING_TOL = 0.7;
const LEG_LAT_MIN_M = 150;
const BASE_LEG_LAT_MAX_M = 600;
const CROSS_LEG_LAT_MAX_M = 800;
const CROSS_LEG_ALONG_PAD_M = 400;
const FINAL_HEADING_TOL = 0.45;
const FINAL_LAT_MAX_M = 300;
const FINAL_GAP_MIN_M = 200;
const FINAL_GAP_MAX_M = 2600;
const PTS_BASE_LEG = 50;
const PTS_CROSS_LEG = 50;
const PTS_FINAL = 150;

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
      Math.abs(Math.abs(d) - Math.PI) < PATTERN_HEADING_TOL &&
      al > LEG_LAT_MIN_M &&
      al < BASE_LEG_LAT_MAX_M &&
      Math.abs(along) < a.len
    ) {
      this.leg = 1;
      return PTS_BASE_LEG;
    }
    if (
      this.leg === 1 &&
      Math.abs(Math.abs(d) - Math.PI / 2) < PATTERN_HEADING_TOL &&
      al > LEG_LAT_MIN_M &&
      al < CROSS_LEG_LAT_MAX_M &&
      Math.abs(along) < a.len / 2 + CROSS_LEG_ALONG_PAD_M
    ) {
      this.leg = 2;
      return PTS_CROSS_LEG;
    }
    if (
      this.leg === 2 &&
      Math.abs(d) < FINAL_HEADING_TOL &&
      al < FINAL_LAT_MAX_M &&
      along < -a.len / 2 - FINAL_GAP_MIN_M &&
      along > -a.len / 2 - FINAL_GAP_MAX_M
    ) {
      this.leg = 3;
      return PTS_FINAL;
    }
    return 0;
  }
}
