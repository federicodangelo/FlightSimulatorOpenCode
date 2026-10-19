import type { Plane } from './plane.ts';

const VAPOR_BANK_SIN = 0.5;
const VAPOR_MIN_SPEED = 55;
const VAPOR_EMIT_INTERVAL = 0.045;
const TRAIL_MIN_SPEED = 95;
const TRAIL_HUMIDITY_MIN = 0.55;
const TRAIL_EMIT_INTERVAL = 0.06;
const TRAIL_BASE_WEIGHT = 0.5;

export interface FxEmitters {
  wings: boolean;
  tail: boolean;
}

export class FlightFx {
  private vaporAcc = 0;
  private trailAcc = 0;

  public update(dt: number, plane: Plane, humidity: number): FxEmitters {
    let wings = false,
      tail = false;
    if (
      (Math.abs(Math.sin(plane.roll)) > VAPOR_BANK_SIN && plane.v > VAPOR_MIN_SPEED) ||
      plane.isStalled()
    ) {
      this.vaporAcc += dt;
      if (this.vaporAcc > VAPOR_EMIT_INTERVAL) {
        this.vaporAcc = 0;
        wings = true;
      }
    }
    if (plane.v > TRAIL_MIN_SPEED && humidity > TRAIL_HUMIDITY_MIN) {
      this.trailAcc += dt * (TRAIL_BASE_WEIGHT + humidity);
      if (this.trailAcc > TRAIL_EMIT_INTERVAL) {
        this.trailAcc = 0;
        tail = true;
      }
    }
    return { wings, tail };
  }
}
