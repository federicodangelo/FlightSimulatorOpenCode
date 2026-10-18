import type { Airport } from './airport.ts';
import { onRunway } from './airport.ts';
import type { Plane } from './plane.ts';

export type Phase = 'airborne' | 'onGround' | 'crashed';

export interface GroundEvent {
  type: 'touchdown' | 'bounce' | 'liftoff' | 'crash';
  sink: number;
  speed: number;
}

export const RIDE_H = 0.9;
export const BOUNCE_SINK = 2.2;
export const CRASH_SINK = 6.5;
export const CRASH_BANK = 0.6;
export const GROUND_BANK = 0.45;
export const TAIL_STRIKE_PITCH = 0.25;
export const LIFTOFF = 52;
export const BLOWOVER = 85;

export class GroundHandling {
  phase: Phase = 'airborne';
  strut = 0;

  reset(): void {
    this.phase = 'airborne';
    this.strut = 0;
  }

  update(plane: Plane, dt: number, airports: Airport[]): GroundEvent | null {
    if (this.phase === 'crashed') return null;
    const gh = plane.groundHeight();
    if (this.phase === 'airborne') {
      if (plane.y > gh + RIDE_H) return null;
      const sink = Math.max(0, -plane.vy);
      const speed = plane.v;
      const onStrip = airports.some((a) => onRunway(a, plane.x, plane.z, 6));
      const tailStrike = plane.pitch > TAIL_STRIKE_PITCH && sink > 1.5;
      if (!onStrip || sink > CRASH_SINK || Math.abs(plane.roll) > CRASH_BANK || tailStrike) {
        this.phase = 'crashed';
        return { type: 'crash', sink, speed };
      }
      if (sink > BOUNCE_SINK) {
        plane.vy = sink * 0.35;
        plane.y = gh + RIDE_H;
        this.strut = Math.min(1, sink / CRASH_SINK);
        return { type: 'bounce', sink, speed };
      }
      this.phase = 'onGround';
      this.strut = 0;
      plane.y = gh + RIDE_H;
      if (plane.vy < 0) plane.vy = 0;
      return { type: 'touchdown', sink, speed };
    }

    if (plane.v > LIFTOFF && (plane.pitch > 0.08 || (plane.v > BLOWOVER && plane.elev < -0.3))) {
      this.phase = 'airborne';
      return { type: 'liftoff', sink: 0, speed: plane.v };
    }
    if (Math.abs(plane.roll) > GROUND_BANK) {
      this.phase = 'crashed';
      return { type: 'crash', sink: 0, speed: plane.v };
    }
    const target = gh + RIDE_H;
    if (plane.y < target) {
      plane.y = target;
      if (plane.vy < 0) {
        this.strut = Math.min(1, this.strut + (target - plane.y) * 0.05);
        plane.vy = 0;
      }
    } else if (plane.y > target + 0.6) {
      plane.vy = Math.min(plane.vy, -2);
    }
    this.levelRoll(plane);
    plane.qB = 0;
    if (Math.abs(plane.rud) < 0.05) plane.rB = 0;
    const rotating = plane.v > LIFTOFF && plane.elev > 0.3;
    if (!rotating) {
      this.levelPitch(plane);
      plane.pB = 0;
    }
    this.strut = Math.max(0, this.strut - dt);
    return null;
  }

  private levelRoll(plane: Plane): void {
    const yaw = Math.atan2(plane.F[0], plane.F[2]);
    plane.R = [Math.cos(yaw), 0, -Math.sin(yaw)];
    plane.axes();
  }

  private levelPitch(plane: Plane): void {
    const fx = plane.F[0];
    const fz = plane.F[2];
    const len = Math.hypot(fx, fz);
    if (len > 1e-6) {
      plane.F = [fx / len, 0, fz / len];
    } else {
      plane.F = [0, 0, 1];
    }
    this.levelRoll(plane);
  }
}
