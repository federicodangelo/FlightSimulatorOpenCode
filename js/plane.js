var SIM = window.SIM || (window.SIM = {});

SIM.STALL = 27;

SIM.Plane = class Plane {
  constructor() { this.reset(); }

  reset() {
    const h = Math.max(SIM.terrainHeight(0, 0), 0);
    this.x = 0; this.y = h + 500; this.z = 0;
    this.v = 70;
    this.yaw = 0; this.pitch = 0.04; this.roll = 0;
    this.throttle = 0.7;
    this.propAngle = 0;
    this.F = [0, Math.sin(0.04), Math.cos(0.04)];
    this.R = [1, 0, 0];
    this.U = SIM.cross(this.F, this.R);
  }

  axes() {
    this.F = SIM.norm(this.F);
    const d = SIM.dot(this.F, this.R);
    this.R = SIM.norm([this.R[0] - this.F[0] * d, this.R[1] - this.F[1] * d, this.R[2] - this.F[2] * d]);
    this.U = SIM.cross(this.F, this.R);
    this.pitch = Math.asin(SIM.clamp(this.F[1], -1, 1));
    this.roll = Math.atan2(-this.R[1], this.U[1]);
    this.yaw = Math.atan2(this.F[0], this.F[2]);
  }

  _rot(a, wx, wy, wz, dt) {
    return [
      a[0] + (wy * a[2] - wz * a[1]) * dt,
      a[1] + (wz * a[0] - wx * a[2]) * dt,
      a[2] + (wx * a[1] - wy * a[0]) * dt
    ];
  }

  update(dt, input) {
    if (input.throttleHold != null) {
      this.throttle += (input.throttleHold - this.throttle) * Math.min(1, 2 * dt);
    } else {
      if (input.throttleUp) this.throttle += 0.5 * dt;
      if (input.throttleDown) this.throttle -= 0.5 * dt;
    }
    this.throttle = SIM.clamp(this.throttle, 0, 1);

    const auth = SIM.clamp(this.v / 55, 0.2, 1);
    const p = (input.pitch || 0) * 1.15 * auth + (input.turbPitch || 0);
    const q = (input.roll || 0) * 2.1 * auth + (input.turbRoll || 0);
    const turn = 9.8 * (-this.R[1]) / Math.max(this.v, 25);
    const rudd = (input.rudder || 0) * 0.55;

    const F = this.F, R = this.R, U = this.U;
    const wx = -p * R[0] - q * F[0] + rudd * U[0];
    const wy = -p * R[1] - q * F[1] + rudd * U[1] + turn;
    const wz = -p * R[2] - q * F[2] + rudd * U[2];

    this.F = this._rot(F, wx, wy, wz, dt);
    this.R = this._rot(R, wx, wy, wz, dt);
    this.axes();

    this.v += ((this.throttle * 115 - this.v) * 0.30 - 9.8 * this.F[1]) * dt;
    if (this.v < 0) this.v = 0;
    const sink = this.v < SIM.STALL ? (1 - this.v / SIM.STALL) * 30 : 0;

    this.propAngle += (8 + this.throttle * 55) * dt;

    this.x += this.F[0] * this.v * dt;
    this.y += this.F[1] * this.v * dt - sink * dt;
    this.z += this.F[2] * this.v * dt;
  }

  isStalled() { return this.v < SIM.STALL; }
  groundHeight() { return SIM.terrainHeight(this.x, this.z); }
};
