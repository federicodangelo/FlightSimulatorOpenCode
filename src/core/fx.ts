import type { Plane } from './plane.ts';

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
    if ((Math.abs(Math.sin(plane.roll)) > 0.5 && plane.v > 55) || plane.isStalled()) {
      this.vaporAcc += dt;
      if (this.vaporAcc > 0.045) {
        this.vaporAcc = 0;
        wings = true;
      }
    }
    if (plane.v > 95 && humidity > 0.55) {
      this.trailAcc += dt * (0.5 + humidity);
      if (this.trailAcc > 0.06) {
        this.trailAcc = 0;
        tail = true;
      }
    }
    return { wings, tail };
  }
}
