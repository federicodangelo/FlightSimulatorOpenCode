import { clamp, cross, dot, norm } from './noise.ts';
import type { InputState, Vec3 } from './types.ts';

export const STALL = 27;

export class Plane {
  x = 0;
  y = 0;
  z = 0;
  v = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  throttle = 0;
  propAngle = 0;
  elev = 0;
  ail = 0;
  rud = 0;
  flap = 0;
  gear = 1;
  F: Vec3 = [0, 0, 1];
  R: Vec3 = [1, 0, 0];
  U: Vec3 = [0, 1, 0];
  height: (x: number, z: number) => number;

  constructor(height: (x: number, z: number) => number) {
    this.height = height;
    this.reset();
  }

  reset() {
    const h = Math.max(this.height(0, 0), 0);
    this.x = 0;
    this.y = h + 500;
    this.z = 0;
    this.v = 70;
    this.yaw = 0;
    this.pitch = 0.04;
    this.roll = 0;
    this.throttle = 0.7;
    this.propAngle = 0;
    this.elev = 0;
    this.ail = 0;
    this.rud = 0;
    this.flap = 0;
    this.gear = 1;
    this.F = [0, Math.sin(0.04), Math.cos(0.04)];
    this.R = [1, 0, 0];
    this.U = cross(this.F, this.R);
  }

  place(x: number, y: number, z: number, yaw: number, v: number, throttle: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.v = v;
    this.throttle = throttle;
    this.propAngle = 0;
    this.elev = 0;
    this.ail = 0;
    this.rud = 0;
    this.flap = 0;
    this.gear = 1;
    this.F = [Math.sin(yaw), 0, Math.cos(yaw)];
    this.R = [Math.cos(yaw), 0, -Math.sin(yaw)];
    this.axes();
  }

  axes() {
    this.F = norm(this.F);
    const d = dot(this.F, this.R);
    this.R = norm([
      this.R[0] - this.F[0] * d,
      this.R[1] - this.F[1] * d,
      this.R[2] - this.F[2] * d,
    ]);
    this.U = cross(this.F, this.R);
    this.pitch = Math.asin(clamp(this.F[1], -1, 1));
    this.roll = Math.atan2(-this.R[1], this.U[1]);
    this.yaw = Math.atan2(this.F[0], this.F[2]);
  }

  _rot(a: Vec3, wx: number, wy: number, wz: number, dt: number): Vec3 {
    return [
      a[0] + (wy * a[2] - wz * a[1]) * dt,
      a[1] + (wz * a[0] - wx * a[2]) * dt,
      a[2] + (wx * a[1] - wy * a[0]) * dt,
    ];
  }

  update(dt: number, input: InputState) {
    if (input.throttleHold != null) {
      this.throttle += (input.throttleHold - this.throttle) * Math.min(1, 2 * dt);
    } else {
      if (input.throttleUp) this.throttle += 0.5 * dt;
      if (input.throttleDown) this.throttle -= 0.5 * dt;
    }
    this.throttle = clamp(this.throttle, 0, 1);

    const auth = clamp(this.v / 55, 0.2, 1);
    const p = (input.pitch || 0) * 1.15 * auth + (input.turbPitch || 0);
    const q = (input.roll || 0) * 2.1 * auth + (input.turbRoll || 0);
    const turn = (9.8 * -this.R[1]) / Math.max(this.v, 25);
    const rudd = (input.rudder || 0) * 0.55;

    const sk = Math.min(1, 8 * dt);
    this.elev += ((input.pitch || 0) - this.elev) * sk;
    this.ail += ((input.roll || 0) - this.ail) * sk;
    this.rud += ((input.rudder || 0) - this.rud) * sk;
    const gearT = this.v < 75 ? 1 : 0;
    this.gear += (gearT - this.gear) * Math.min(1, 0.7 * dt);
    const flapT = this.gear > 0.5 && this.v < 60 ? 1 : 0;
    this.flap += (flapT - this.flap) * Math.min(1, 0.5 * dt);

    const F = this.F,
      R = this.R,
      U = this.U;
    const wx = -p * R[0] - q * F[0] + rudd * U[0];
    const wy = -p * R[1] - q * F[1] + rudd * U[1] + turn;
    const wz = -p * R[2] - q * F[2] + rudd * U[2];

    this.F = this._rot(F, wx, wy, wz, dt);
    this.R = this._rot(R, wx, wy, wz, dt);
    this.axes();

    this.v += ((this.throttle * 115 - this.v) * 0.3 - 9.8 * this.F[1]) * dt;
    if (this.v < 0) this.v = 0;
    const sink = this.v < STALL ? (1 - this.v / STALL) * 30 : 0;

    this.propAngle += (8 + this.throttle * 55) * dt;

    this.x += this.F[0] * this.v * dt;
    this.y += this.F[1] * this.v * dt - sink * dt;
    this.z += this.F[2] * this.v * dt;
  }

  isStalled() {
    return this.v < STALL;
  }
  groundHeight() {
    return Math.max(this.height(this.x, this.z), 0);
  }
}
