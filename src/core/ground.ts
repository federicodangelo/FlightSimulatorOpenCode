import type { Airport } from './airport.ts';
import { onRunway } from './airport.ts';
import type { Plane } from './plane.ts';

export type Phase = 'airborne' | 'onGround' | 'crashed';

export interface GroundEvent {
  type: 'touchdown' | 'bounce' | 'liftoff' | 'crash';
  sink: number;
  speed: number;
  arrived: boolean;
  rough?: boolean;
}

export const RIDE_H = 0.9;
export const BOUNCE_SINK = 2.2;
export const CRASH_SINK = 6.5;
export const CRASH_BANK = 0.6;
export const GROUND_BANK = 0.45;
export const TAIL_STRIKE_PITCH = 0.25;
export const LIFTOFF = 52;
export const BLOWOVER = 85;
export const ARRIVE_H = 5;
export const STRIP_MARGIN_M = 6;
export const GEAR_CONTACT_MIN = 0.5;
export const OFF_STRIP_SLOPE = 0.25;
export const OFF_STRIP_SPEED = 45;
export const OFF_STRIP_SINK = 3;
export const OFF_STRIP_BANK = 0.35;
export const SLOPE_PROBE_M = 12;
const TAIL_STRIKE_SINK = 1.5;
const BOUNCE_RESTITUTION = 0.35;
const STRUT_GAIN = 0.05;
const FLOAT_GUARD_M = 0.6;
const FLOAT_SINK_CMD = -2;
const LEVEL_RUDDER_DZ = 0.05;
const LIFTOFF_PITCH = 0.08;
const BLOWOVER_ELEV = -0.3;
const ROTATE_ELEV = 0.3;

export function localSlope(
  height: (x: number, z: number) => number,
  x: number,
  z: number,
  probe = SLOPE_PROBE_M,
): number {
  const h = (xx: number, zz: number): number => Math.max(height(xx, zz), 0);
  const gx = (h(x + probe, z) - h(x - probe, z)) / (2 * probe);
  const gz = (h(x, z + probe) - h(x, z - probe)) / (2 * probe);
  return Math.hypot(gx, gz);
}

export class GroundHandling {
  public phase: Phase = 'airborne';
  public strut = 0;
  private airMax = Number.POSITIVE_INFINITY;

  public reset(): void {
    this.phase = 'airborne';
    this.strut = 0;
    this.airMax = Number.POSITIVE_INFINITY;
  }

  public update(plane: Plane, dt: number, airports: Airport[]): GroundEvent | null {
    if (this.phase === 'crashed') return null;
    const gh = plane.groundHeight();
    if (this.phase === 'airborne') {
      this.airMax = Math.max(this.airMax, plane.y - gh);
      if (plane.y > gh + RIDE_H) return null;
      const sink = Math.max(0, -plane.vy);
      const speed = plane.v;
      const onStrip = airports.some((a) => onRunway(a, plane.x, plane.z, STRIP_MARGIN_M));
      const tailStrike = plane.pitch > TAIL_STRIKE_PITCH && sink > TAIL_STRIKE_SINK;
      const gearDown = plane.gear > GEAR_CONTACT_MIN;
      const softField =
        !onStrip &&
        plane.height(plane.x, plane.z) >= 0 &&
        localSlope(plane.height, plane.x, plane.z) <= OFF_STRIP_SLOPE &&
        speed <= OFF_STRIP_SPEED &&
        gearDown;
      if (
        (!onStrip && !softField) ||
        !gearDown ||
        sink > (softField ? OFF_STRIP_SINK : CRASH_SINK) ||
        Math.abs(plane.roll) > (softField ? OFF_STRIP_BANK : CRASH_BANK) ||
        tailStrike
      ) {
        this.phase = 'crashed';
        return { type: 'crash', sink, speed, arrived: false };
      }
      if (sink > BOUNCE_SINK) {
        plane.vy = sink * BOUNCE_RESTITUTION;
        plane.y = gh + RIDE_H;
        this.strut = Math.min(1, sink / CRASH_SINK);
        return { type: 'bounce', sink, speed, arrived: false };
      }
      this.phase = 'onGround';
      this.strut = 0;
      plane.y = gh + RIDE_H;
      if (plane.vy < 0) plane.vy = 0;
      return {
        type: 'touchdown',
        sink,
        speed,
        arrived: this.airMax > ARRIVE_H,
        rough: softField,
      };
    }

    if (
      plane.v > LIFTOFF &&
      (plane.pitch > LIFTOFF_PITCH || (plane.v > BLOWOVER && plane.elev < BLOWOVER_ELEV))
    ) {
      this.phase = 'airborne';
      this.airMax = 0;
      return { type: 'liftoff', sink: 0, speed: plane.v, arrived: false };
    }
    if (Math.abs(plane.roll) > GROUND_BANK) {
      this.phase = 'crashed';
      return { type: 'crash', sink: 0, speed: plane.v, arrived: false };
    }
    if (plane.gear < GEAR_CONTACT_MIN) {
      this.phase = 'crashed';
      return { type: 'crash', sink: 0, speed: plane.v, arrived: false };
    }
    const target = gh + RIDE_H;
    if (plane.y < target) {
      // Sample the drop before clamping: after plane.y is raised the same
      // difference is identically zero, so the strut never compressed.
      const drop = target - plane.y;
      plane.y = target;
      if (plane.vy < 0) {
        this.strut = Math.min(1, this.strut + drop * STRUT_GAIN);
        plane.vy = 0;
      }
    } else if (plane.y > target + FLOAT_GUARD_M) {
      plane.vy = Math.min(plane.vy, FLOAT_SINK_CMD);
    }
    this.levelRoll(plane);
    plane.qB = 0;
    if (Math.abs(plane.rud) < LEVEL_RUDDER_DZ) plane.rB = 0;
    const rotating = plane.v > LIFTOFF && plane.elev > ROTATE_ELEV;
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
