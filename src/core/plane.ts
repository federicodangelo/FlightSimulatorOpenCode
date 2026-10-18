import { clamp, cross, dot, norm } from './noise.ts';
import type { InputState, Vec3 } from './types.ts';

export const STALL = 43;
export const AOACRIT = 0.24;
export const TRIM0 = 0.05;

const G = 9.8;
const K = 0.004;
const CD0 = 0.03;
const KI = 0.06;
const TMAX = 6.5;
const VMO = 140;
const KSTAB = 2.6;
const KDAMP = 0.6;
const KKEEL = 0.09;
const KWV = 0.35;
const KRSIDE = 0.2;
const KADV = 0.12;
const GE_RANGE = 6;
const VLO = 100;
const FLAPVMO = 90;
const TRIMRATE = 0.04;
const KIN = 5;
const PMAX = 1.4;
const QMAX = 2.2;
const RMAX = 0.7;

export function liftCoef(alpha: number, flap: number): number {
  const cl0 = 0.3 + 0.55 * flap;
  const clMax = 1.35 + 0.5 * flap;
  const slope = (clMax - cl0) / AOACRIT;
  const aa = Math.abs(alpha);
  if (aa <= AOACRIT) return cl0 + slope * alpha;
  const s = alpha < 0 ? -1 : 1;
  return s * clMax * Math.max(0.3, 1 - (aa - AOACRIT) * 1.6);
}

export class Plane {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  v = 0;
  alpha = 0;
  beta = 0;
  gLoad = 1;
  peakG = 1;
  fuelFrac = 1;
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
  gearCmd = 1;
  flapDetent = 0;
  trim = TRIM0;
  wind: Vec3 = [0, 0, 0];
  F: Vec3 = [0, 0, 1];
  R: Vec3 = [1, 0, 0];
  U: Vec3 = [0, 1, 0];
  height: (x: number, z: number) => number;
  private alphaPrev = 0;
  pB = 0;
  qB = 0;
  rB = 0;

  constructor(height: (x: number, z: number) => number) {
    this.height = height;
    this.reset();
  }

  reset() {
    const h = Math.max(this.height(0, 0), 0);
    this.x = 0;
    this.y = h + 500;
    this.z = 0;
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
    this.gearCmd = 1;
    this.flapDetent = 0;
    this.trim = TRIM0;
    this.gLoad = 1;
    this.peakG = 1;
    this.fuelFrac = 1;
    this.beta = 0;
    this.F = [0, Math.sin(0.04), Math.cos(0.04)];
    this.R = [1, 0, 0];
    this.U = cross(this.F, this.R);
    this.v = 70;
    this.vx = this.F[0] * this.v;
    this.vy = this.F[1] * this.v;
    this.vz = this.F[2] * this.v;
    this.alpha = TRIM0;
    this.alphaPrev = TRIM0;
  }

  place(x: number, y: number, z: number, yaw: number, v: number, throttle: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.throttle = throttle;
    this.propAngle = 0;
    this.elev = 0;
    this.ail = 0;
    this.rud = 0;
    this.flap = 0;
    this.gear = 1;
    this.gearCmd = 1;
    this.flapDetent = 0;
    this.trim = TRIM0;
    this.gLoad = 1;
    this.peakG = 1;
    this.fuelFrac = 1;
    this.beta = 0;
    this.F = [Math.sin(yaw), 0, Math.cos(yaw)];
    this.R = [Math.cos(yaw), 0, -Math.sin(yaw)];
    this.axes();
    this.v = v;
    this.vx = this.F[0] * v;
    this.vy = this.F[1] * v;
    this.vz = this.F[2] * v;
    this.alpha = TRIM0;
    this.alphaPrev = TRIM0;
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

    const F = this.F,
      R = this.R,
      U = this.U;
    const avx = this.vx - this.wind[0],
      avy = this.vy - this.wind[1],
      avz = this.vz - this.wind[2];
    const v = Math.hypot(avx, avy, avz);
    this.v = v;
    const vf = avx * F[0] + avy * F[1] + avz * F[2];
    const vu = avx * U[0] + avy * U[1] + avz * U[2];
    const vr = avx * R[0] + avy * R[1] + avz * R[2];
    const alpha = v > 1 ? Math.atan2(-vu, Math.max(vf, 0.5)) : 0;
    const beta = v > 1 ? Math.asin(clamp(vr / v, -1, 1)) : 0;
    this.alpha = alpha;
    this.beta = beta;

    const sk = Math.min(1, 8 * dt);
    this.elev += ((input.pitch || 0) - this.elev) * sk;
    this.ail += ((input.roll || 0) - this.ail) * sk;
    this.rud += ((input.rudder || 0) - this.rud) * sk;
    if (input.trimUp) this.trim += TRIMRATE * dt;
    if (input.trimDown) this.trim -= TRIMRATE * dt;
    if (input.trimReset) this.trim = clamp(this.alpha, -0.12, 0.3);
    this.trim = clamp(this.trim, -0.12, 0.3);
    if (input.gearSet != null && !(input.gearSet === 0 && v > VLO)) this.gearCmd = input.gearSet;
    if (input.flapSet != null) this.flapDetent = clamp(Math.round(input.flapSet), 0, 2);
    if (v > FLAPVMO) this.flapDetent = 0;
    const gearT = this.gearCmd;
    const flapT = this.flapDetent / 2;
    this.gear += (gearT - this.gear) * Math.min(1, 0.7 * dt);
    this.flap += (flapT - this.flap) * Math.min(1, 0.5 * dt);

    const aoaOver = Math.max(0, Math.abs(alpha) - AOACRIT);
    const buffet = aoaOver > 0.02 ? aoaOver - 0.02 : 0;
    const wingDrop = buffet > 0 ? -Math.sign(this.roll || 0.01) * buffet * 2.4 : 0;
    const noseDrop = buffet > 0 ? -Math.sign(alpha) * buffet * 3.2 : 0;

    const gh = Math.max(this.height(this.x, this.z), 0);
    const onGround = this.y <= gh + 0.9;
    const gs = Math.hypot(this.vx, this.vz);
    const auth = clamp((v * v) / 4900, onGround ? 0 : 0.15, 1.6);
    const aRate = dt > 0 ? (alpha - this.alphaPrev) / dt : 0;
    this.alphaPrev = alpha;
    const stab = KSTAB * (this.trim - alpha) * auth - KDAMP * aRate * auth * 0.1;
    const turn = (9.8 * -R[1]) / Math.max(v, 25);
    const steer = onGround ? this.rud * 0.6 * Math.min(1, gs / 25) : 0;
    const rudd = onGround ? 0 : (input.rudder || 0) * 0.55;
    const wv = onGround ? 0 : KWV * beta * auth;
    const adv = onGround ? 0 : -KADV * this.ail * auth;

    const sa = Math.sqrt(auth);
    const pCmd = clamp(
      (input.pitch || 0) * 1.15 * auth + stab + (input.turbPitch || 0) + noseDrop,
      -PMAX * sa,
      PMAX * sa,
    );
    const qCmd = clamp(
      (input.roll || 0) * 2.1 * auth + (input.turbRoll || 0) + wingDrop,
      -QMAX * sa,
      QMAX * sa,
    );
    const rCmd = clamp(rudd + wv + adv + steer, -RMAX * sa, RMAX * sa);
    const ik = Math.min(1, KIN * dt);
    this.pB += (pCmd - this.pB) * ik;
    this.qB += (qCmd - this.qB) * ik;
    this.rB += (rCmd - this.rB) * ik;

    const wx = -this.pB * R[0] - this.qB * F[0] + this.rB * U[0];
    const wy = -this.pB * R[1] - this.qB * F[1] + this.rB * U[1] + turn;
    const wz = -this.pB * R[2] - this.qB * F[2] + this.rB * U[2];
    this.F = this._rot(F, wx, wy, wz, dt);
    this.R = this._rot(R, wx, wy, wz, dt);
    this.axes();

    const cl = liftCoef(alpha, this.flap);
    const agl = this.y - Math.max(this.height(this.x, this.z), 0);
    const ge = agl > 0 && agl < GE_RANGE ? 1 - agl / GE_RANGE : 0;
    const lift = K * v * v * cl * (1 + 0.22 * ge);
    const cd = CD0 + KI * (1 - 0.35 * ge) * cl * cl + 0.008 * this.gear + 0.015 * this.flap;
    const drag = K * v * v * cd;
    const thrust = this.throttle * TMAX * Math.max(0, 1 - v / VMO);
    const inv = v > 0.001 ? 1 / v : 0;
    const keel = -KKEEL * vr;
    const rside = onGround ? 0 : this.rud * KRSIDE * auth * v;
    this.gLoad = lift / G;
    this.peakG = Math.max(this.gLoad, this.peakG - 0.12 * dt);
    this.vx += (F[0] * thrust - avx * inv * drag + U[0] * lift + R[0] * (keel + rside)) * dt;
    this.vy += (F[1] * thrust - avy * inv * drag + U[1] * lift + R[1] * (keel + rside) - G) * dt;
    this.vz += (F[2] * thrust - avz * inv * drag + U[2] * lift + R[2] * (keel + rside)) * dt;
    this.vy -= 0.02 * this.vy * dt;
    if (input.brake && onGround) {
      const bf = Math.min(1, 2.5 * dt);
      this.vx -= this.vx * bf;
      this.vz -= this.vz * bf;
    }

    this.propAngle += (8 + this.throttle * 55) * dt;

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
  }

  isStalled() {
    return this.alpha > AOACRIT * 0.95;
  }

  groundHeight() {
    return Math.max(this.height(this.x, this.z), 0);
  }
}
