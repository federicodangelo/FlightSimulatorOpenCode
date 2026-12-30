import {
  AOACRIT,
  dragCoef,
  dragForce,
  groundEffect,
  liftCoef,
  liftForce,
  thrustForce,
} from './aero.ts';
import { RIDE_H } from './ground.ts';
import { clamp, cross } from './noise.ts';
import { alignAxes, integratePosition, integrateVelocity, rotateBody } from './rigidbody.ts';
import type { InputState, Vec3 } from './types.ts';

export { AOACRIT, liftCoef, STALL } from './aero.ts';

export const TRIM0 = 0;

const G = 9.8;
const KSTAB = 2.6;
const KDAMP = 0.6;
const KKEEL = 0.09;
const KWV = 0.35;
const KRSIDE = 0.2;
const KADV = 0.12;
const VLO = 100;
const FLAPVMO = 90;
const TRIMRATE = 0.04;
const KIN = 6;
const PMAX = 0.95;
const QMAX = 1.5;
const RMAX = 0.6;
const AUTOTHROTTLE_RATE = 2;
const THROTTLE_RATE = 0.5;
const AOA_MIN_V = 1;
const VF_FLOOR = 0.5;
const CTRL_RATE = 8;
const TRIM_MIN = -0.12;
const TRIM_MAX = 0.3;
const GEAR_RATE = 0.7;
const FLAP_RATE = 0.5;
const BUFFET_ONSET = 0.02;
const BUFFET_WINGROLL = 2.4;
const BUFFET_NOSEPITCH = 3.2;
const AUTH_DENOM = 4900;
const AUTH_MIN = 0.15;
const AUTH_MAX = 1.6;
const STAB_DAMP = 0.1;
const TURN_V_MIN = 25;
const GROUND_STEER = 1.0;
const GROUND_STEER_V = 25;
const GROUND_RMAX = 0.7;
const RUDDER_AUTH = 0.55;
const PITCH_EFF = 1.15;
const ROLL_EFF = 2.1;
const P_RATE_DAMP = 0.45;
const Q_RATE_DAMP = 0.6;
const CMD_AUTH_MAX = 1;
const ASSIST_DZ = 0.1;
const AUTOTRIM_RATE = 0.8;
const LEVEL_RATE = 0.8;
const LEVEL_MAX = 0.35;
const VY_RELAX = 0.02;
const PEAKG_DECAY = 0.12;
const BRAKE_RATE = 2.5;
const PROP_IDLE = 8;
const PROP_MAX = 55;
const SPAWN_ALT_M = 500;
const SPAWN_PITCH = 0.04;
const SPAWN_THROTTLE = 0.7;
const SPAWN_V = 70;
const STALL_HYST = 0.95;

export class Plane {
  public x = 0;
  public y = 0;
  public z = 0;
  public vx = 0;
  public vy = 0;
  public vz = 0;
  public v = 0;
  public alpha = 0;
  public beta = 0;
  public gLoad = 1;
  public peakG = 1;
  public fuelFrac = 1;
  public yaw = 0;
  public pitch = 0;
  public roll = 0;
  public throttle = 0;
  public propAngle = 0;
  public elev = 0;
  public ail = 0;
  public rud = 0;
  public flap = 0;
  public gear = 1;
  public gearCmd = 1;
  public flapDetent = 0;
  public trim = TRIM0;
  public wind: Vec3 = [0, 0, 0];
  public F: Vec3 = [0, 0, 1];
  public R: Vec3 = [1, 0, 0];
  public U: Vec3 = [0, 1, 0];
  public height: (x: number, z: number) => number;
  private alphaPrev = 0;
  public pB = 0;
  public qB = 0;
  public rB = 0;
  public assist = false;

  constructor(height: (x: number, z: number) => number) {
    this.height = height;
    this.reset();
  }

  public reset() {
    const h = Math.max(this.height(0, 0), 0);
    this.x = 0;
    this.y = h + SPAWN_ALT_M;
    this.z = 0;
    this.yaw = 0;
    this.pitch = SPAWN_PITCH;
    this.roll = 0;
    this.throttle = SPAWN_THROTTLE;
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
    this.F = [0, Math.sin(SPAWN_PITCH), Math.cos(SPAWN_PITCH)];
    this.R = [1, 0, 0];
    this.U = cross(this.F, this.R);
    this.v = SPAWN_V;
    this.vx = this.F[0] * this.v;
    this.vy = this.F[1] * this.v;
    this.vz = this.F[2] * this.v;
    this.alpha = TRIM0;
    this.alphaPrev = TRIM0;
  }

  public place(x: number, y: number, z: number, yaw: number, v: number, throttle: number): void {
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
    // Body rates are integrated, not derived from the axes, so a respawn in the
    // middle of a spin would keep rotating the "placed" aircraft on frame 1.
    this.pB = 0;
    this.qB = 0;
    this.rB = 0;
  }

  public axes() {
    alignAxes(this);
    this.pitch = Math.asin(clamp(this.F[1], -1, 1));
    this.roll = Math.atan2(-this.R[1], this.U[1]);
    this.yaw = Math.atan2(this.F[0], this.F[2]);
  }

  public update(dt: number, input: InputState) {
    if (input.throttleHold != null) {
      this.throttle += (input.throttleHold - this.throttle) * Math.min(1, AUTOTHROTTLE_RATE * dt);
    } else {
      if (input.throttleUp) this.throttle += THROTTLE_RATE * dt;
      if (input.throttleDown) this.throttle -= THROTTLE_RATE * dt;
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
    const alpha = v > AOA_MIN_V ? Math.atan2(-vu, Math.max(vf, VF_FLOOR)) : 0;
    const beta = v > AOA_MIN_V ? Math.asin(clamp(vr / v, -1, 1)) : 0;
    this.alpha = alpha;
    this.beta = beta;

    const sk = Math.min(1, CTRL_RATE * dt);
    this.elev += ((input.pitch || 0) - this.elev) * sk;
    this.ail += ((input.roll || 0) - this.ail) * sk;
    this.rud += ((input.rudder || 0) - this.rud) * sk;
    if (input.trimUp) this.trim += TRIMRATE * dt;
    if (input.trimDown) this.trim -= TRIMRATE * dt;
    if (input.trimReset) this.trim = clamp(this.alpha, TRIM_MIN, TRIM_MAX);
    this.trim = clamp(this.trim, TRIM_MIN, TRIM_MAX);
    if (input.gearSet != null && !(input.gearSet === 0 && v > VLO)) this.gearCmd = input.gearSet;
    if (input.flapSet != null) this.flapDetent = clamp(Math.round(input.flapSet), 0, 2);
    if (v > FLAPVMO) this.flapDetent = 0;
    const gearT = this.gearCmd;
    const flapT = this.flapDetent / 2;
    this.gear += (gearT - this.gear) * Math.min(1, GEAR_RATE * dt);
    this.flap += (flapT - this.flap) * Math.min(1, FLAP_RATE * dt);

    const aoaOver = Math.max(0, Math.abs(alpha) - AOACRIT);
    const buffet = aoaOver > BUFFET_ONSET ? aoaOver - BUFFET_ONSET : 0;
    const wingDrop = buffet > 0 ? -Math.sign(this.roll || 0.01) * buffet * BUFFET_WINGROLL : 0;
    const noseDrop = buffet > 0 ? -Math.sign(alpha) * buffet * BUFFET_NOSEPITCH : 0;

    const gh = Math.max(this.height(this.x, this.z), 0);
    const onGround = this.y <= gh + RIDE_H;
    const gs = Math.hypot(this.vx, this.vz);
    const auth = clamp((v * v) / AUTH_DENOM, onGround ? 0 : AUTH_MIN, AUTH_MAX);
    const cmdAuth = Math.min(CMD_AUTH_MAX, auth);
    const aRate = dt > 0 ? (alpha - this.alphaPrev) / dt : 0;
    this.alphaPrev = alpha;
    const stab = KSTAB * (this.trim - alpha) * auth - KDAMP * aRate * auth * STAB_DAMP;
    const turn = (G * -R[1]) / Math.max(v, TURN_V_MIN);
    const steer = onGround
      ? this.rud * GROUND_STEER * Math.sqrt(Math.min(1, gs / GROUND_STEER_V))
      : 0;
    const rudd = onGround ? 0 : (input.rudder || 0) * RUDDER_AUTH;
    const wv = onGround ? 0 : KWV * beta * auth;
    const adv = onGround ? 0 : -KADV * this.ail * auth;

    let level = 0;
    if (this.assist && !onGround) {
      if (Math.abs(input.roll || 0) < ASSIST_DZ) {
        level = clamp(-this.roll * LEVEL_RATE, -LEVEL_MAX, LEVEL_MAX) * cmdAuth;
      }
      if (Math.abs(input.pitch || 0) < ASSIST_DZ) {
        const t = clamp(this.alpha, TRIM_MIN, TRIM_MAX);
        this.trim += (t - this.trim) * Math.min(1, AUTOTRIM_RATE * dt);
      }
    }

    const sa = Math.sqrt(cmdAuth);
    const pCmd = clamp(
      ((input.pitch || 0) * PITCH_EFF - P_RATE_DAMP * this.pB) * cmdAuth + stab + noseDrop,
      -PMAX * sa,
      PMAX * sa,
    );
    const qCmd = clamp(
      ((input.roll || 0) * ROLL_EFF - Q_RATE_DAMP * this.qB) * cmdAuth + wingDrop + level,
      -QMAX * sa,
      QMAX * sa,
    );
    const rCmd = onGround
      ? clamp(steer, -GROUND_RMAX, GROUND_RMAX)
      : clamp(rudd + wv + adv + steer, -RMAX * sa, RMAX * sa);
    const ik = Math.min(1, KIN * dt);
    this.pB += (pCmd - this.pB) * ik;
    this.qB += (qCmd - this.qB) * ik;
    this.rB += (rCmd - this.rB) * ik;

    const wx = -this.pB * R[0] - this.qB * F[0] + this.rB * U[0];
    const wy = -this.pB * R[1] - this.qB * F[1] + this.rB * U[1] + turn;
    const wz = -this.pB * R[2] - this.qB * F[2] + this.rB * U[2];
    rotateBody(this, wx, wy, wz, dt);
    this.axes();

    const cl = liftCoef(alpha, this.flap);
    const agl = this.y - Math.max(this.height(this.x, this.z), 0);
    const ge = groundEffect(agl);
    const lift = liftForce(v, cl, ge);
    const cd = dragCoef(cl, ge, this.gear, this.flap);
    const drag = dragForce(v, cd);
    const thrust = thrustForce(this.throttle, v);
    const inv = v > 0.001 ? 1 / v : 0;
    const keel = -KKEEL * vr;
    const rside = onGround ? 0 : this.rud * KRSIDE * auth * v;
    this.gLoad = lift / G;
    this.peakG = Math.max(this.gLoad, this.peakG - PEAKG_DECAY * dt);
    const side = keel + rside;
    integrateVelocity(
      this,
      F[0] * thrust - avx * inv * drag + U[0] * lift + R[0] * side,
      F[1] * thrust - avy * inv * drag + U[1] * lift + R[1] * side - G,
      F[2] * thrust - avz * inv * drag + U[2] * lift + R[2] * side,
      dt,
    );
    this.vy -= VY_RELAX * this.vy * dt;
    if (input.brake && onGround) {
      const bf = Math.min(1, BRAKE_RATE * dt);
      this.vx -= this.vx * bf;
      this.vz -= this.vz * bf;
    }

    this.propAngle += (PROP_IDLE + this.throttle * PROP_MAX) * dt;

    integratePosition(this, dt);
  }

  public isStalled() {
    // The aero model breaks lift on |alpha| (see liftCoef), so an inverted
    // dive past -AOACRIT is a stall too; testing the signed value left the
    // warning, the horn and the recovery hints blind to it.
    return Math.abs(this.alpha) > AOACRIT * STALL_HYST;
  }

  public groundHeight() {
    return Math.max(this.height(this.x, this.z), 0);
  }
}
