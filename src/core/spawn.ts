import type { Plane } from './plane.ts';
import type { Ring } from './types.ts';

const RING_R_SMALL_M = 45;
const RING_R_BIG_M = 70;
const RING_ALT_BASE_M = 200;
const RING_ALT_SPAN_M = 450;
const TALL_ALT_BASE_M = 300;
const TALL_ALT_SPAN_M = 300;
const MOVER_AMP_BASE_M = 120;
const MOVER_AMP_SPAN_M = 140;
// Extra headroom between the lowest point of a mover's swing and the sampled
// ground, on top of the ring radius itself.
const MOVER_CLEAR_M = 20;
const MOVER_SPD_BASE = 0.5;
const MOVER_SPD_SPAN = 0.6;
const CHAIN_LEN = 3;
const CHAIN_STEP_M = 550;
const CHAIN_HEADING_JITTER = 0.35;
const CHAIN_OFFSET_M = 210;
const CHAIN_SMALL_CHANCE = 0.4;
const CHANCE_CHAIN_START = 0.35;
const CHAIN_START_DIST_BASE_M = 900;
const CHAIN_START_DIST_SPAN_M = 600;
const FREE_DIST_BASE_M = 700;
const FREE_DIST_SPAN_M = 2000;
const PLACE_TRIES = 6;
// Cumulative cut points on one [0,1) draw, so a single random value picks the
// ring shape: kind 1 (bobbing hoop) takes the first 15% of rolls, kind 2 (small
// radius) the next 12%, kind 3 (high altitude) the next 9%, and the remaining
// 64% spawn a plain ring. Chain rings roll their own kind separately.
const KIND1_CUT = 0.15;
const KIND2_CUT = 0.27;
const KIND3_CUT = 0.36;

/** Ring shape for one [0,1) draw, per the cut points above. */
export function ringKind(roll: number): number {
  return roll < KIND1_CUT ? 1 : roll < KIND2_CUT ? 2 : roll < KIND3_CUT ? 3 : 0;
}

export class RingSpawner {
  private height: (x: number, z: number) => number;
  private rand: () => number;
  private avoid: ((x: number, z: number) => boolean) | null;
  private chainLeft = 0;
  private chainA = 0;
  private chainX = 0;
  private chainZ = 0;
  private chainSide = 1;

  constructor(
    height: (x: number, z: number) => number,
    rand: () => number,
    avoid?: (x: number, z: number) => boolean,
  ) {
    this.height = height;
    this.rand = rand;
    this.avoid = avoid ?? null;
  }

  private placeRing(r: Ring, kind: number) {
    r.kind = kind;
    r.r = kind === 2 ? RING_R_SMALL_M : RING_R_BIG_M;
    const ground = Math.max(this.height(r.x, r.z), 0);
    r.y = ground + RING_ALT_BASE_M + this.rand() * RING_ALT_SPAN_M;
    if (kind === 3) r.y = ground + TALL_ALT_BASE_M + this.rand() * TALL_ALT_SPAN_M;
    r.baseY = r.y;
    // world.update() swings a mover down by its full amplitude, so an untrimmed
    // 120-260 m amp on a ring whose base clearance is the 200 m minimum buries
    // the hoop in terrain at the bottom of the bob.
    r.amp = 0;
    if (kind === 1) {
      const swing = MOVER_AMP_BASE_M + this.rand() * MOVER_AMP_SPAN_M;
      r.amp = Math.max(0, Math.min(swing, r.y - (ground + r.r + MOVER_CLEAR_M)));
    }
    r.spd = MOVER_SPD_BASE + this.rand() * MOVER_SPD_SPAN;
    r.ph = this.rand() * Math.PI * 2;
    r.flash = 0;
  }

  public spawn(r: Ring, plane: Plane) {
    if (this.chainLeft > 0) {
      this.chainLeft--;
      this.chainA += (this.rand() - 0.5) * CHAIN_HEADING_JITTER;
      this.chainX += Math.cos(this.chainA) * CHAIN_STEP_M;
      this.chainZ += Math.sin(this.chainA) * CHAIN_STEP_M;
      this.chainSide *= -1;
      r.x = this.chainX + Math.cos(this.chainA + Math.PI / 2) * CHAIN_OFFSET_M * this.chainSide;
      r.z = this.chainZ + Math.sin(this.chainA + Math.PI / 2) * CHAIN_OFFSET_M * this.chainSide;
      if (!this.avoid?.(r.x, r.z)) {
        r.nx = Math.cos(this.chainA);
        r.nz = Math.sin(this.chainA);
        this.placeRing(r, this.rand() < CHAIN_SMALL_CHANCE ? 2 : 0);
        return;
      }
      this.chainLeft = 0;
    }
    if (this.rand() < CHANCE_CHAIN_START) {
      const a0 = this.rand() * Math.PI * 2;
      const d0 = CHAIN_START_DIST_BASE_M + this.rand() * CHAIN_START_DIST_SPAN_M;
      const cx = plane.x + Math.cos(a0) * d0,
        cz = plane.z + Math.sin(a0) * d0;
      if (!this.avoid?.(cx, cz)) {
        this.chainLeft = CHAIN_LEN;
        this.chainA = a0;
        this.chainX = cx;
        this.chainZ = cz;
        this.chainSide = 1;
        this.spawn(r, plane);
        return;
      }
    }
    let a = this.rand() * Math.PI * 2,
      d = FREE_DIST_BASE_M + this.rand() * FREE_DIST_SPAN_M;
    for (let tries = 0; tries < PLACE_TRIES; tries++) {
      r.x = plane.x + Math.cos(a) * d;
      r.z = plane.z + Math.sin(a) * d;
      if (!this.avoid?.(r.x, r.z)) break;
      a = this.rand() * Math.PI * 2;
      d = FREE_DIST_BASE_M + this.rand() * FREE_DIST_SPAN_M;
    }
    const na = this.rand() * Math.PI * 2;
    r.nx = Math.sin(na);
    r.nz = Math.cos(na);
    this.placeRing(r, ringKind(this.rand()));
  }
}
