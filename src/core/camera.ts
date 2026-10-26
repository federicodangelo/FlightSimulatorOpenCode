import { clamp, dot } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Matrix4, Vec3 } from './types.ts';

export type ViewMode = 'chase' | 'cockpit';

const COCKPIT_YAW_LIMIT_RAD = 0.7;
const PAN_PITCH_LIMIT_RAD = 0.4;
const PAN_SPRINGBACK_RATE = 1.5;
const PAN_FOLLOW_RATE = 14;
const COCKPIT_FOCAL_H = 1.35;
const CHASE_FOCAL_H = 1.12;
const FOCAL_SPEED_REF = 120;
const FOCAL_SPEED_SHRINK = 0.1;
const COCKPIT_FWD_M = 1.0;
const COCKPIT_UP_M = 0.9;
const COCKPIT_PAN_SIDE = 0.05;
const CHASE_BACK_M = 26;
const CHASE_UP_M = 7;
const CHASE_POS_FOLLOW_RATE = 10;
const SHAKE_DECAY_RATE = 1.6;
const SHAKE_MAX_PX = 16;
const MIN_DRAW_DIST_M = 1;
const FOG_START_M = 1800;
const FOG_SPAN_M = 6500;
const FOG_MAX_T = 0.92;
const NEAR_CLIP_M = 2;
const FAR_CLIP_M = 12000;

function rotAxis(a: Vec3, k: Vec3, ang: number): Vec3 {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const kx = k[1] * a[2] - k[2] * a[1],
    ky = k[2] * a[0] - k[0] * a[2],
    kz = k[0] * a[1] - k[1] * a[0];
  return [a[0] * c + kx * s, a[1] * c + ky * s, a[2] * c + kz * s];
}

export class Camera {
  public pos: Vec3 | null = null;
  public F: Vec3 = [0, 0, 1];
  public R: Vec3 = [1, 0, 0];
  public U: Vec3 = [0, 1, 0];
  public focal = 0;
  private w = 0;
  private h = 0;
  private cx = 0;
  private cy = 0;
  public sx = 0;
  public sy = 0;
  public shake = 0;
  public viewMode: ViewMode = 'chase';
  public far = FAR_CLIP_M;
  public fogStart = FOG_START_M;
  public fogSpan = FOG_SPAN_M;
  public panYaw = 0;
  public panPitch = 0;
  public panTYaw = 0;
  public panTPitch = 0;
  public panHold = false;
  // Camera shake must not reach for global randomness: core stays replayable,
  // so the jitter stream is injected. Math.random remains only the fallback for
  // standalone use (same convention as TerrainFieldFbm and World).
  private rand: () => number;

  constructor(rand: () => number = Math.random) {
    this.rand = rand;
  }

  public addPan(dyaw: number, dpitch: number): void {
    this.panTYaw += dyaw;
    if (this.viewMode === 'chase') {
      while (this.panTYaw > Math.PI) this.panTYaw -= Math.PI * 2;
      while (this.panTYaw < -Math.PI) this.panTYaw += Math.PI * 2;
    } else {
      this.panTYaw = clamp(this.panTYaw, -COCKPIT_YAW_LIMIT_RAD, COCKPIT_YAW_LIMIT_RAD);
    }
    this.panTPitch += dpitch;
    this.panTPitch = clamp(this.panTPitch, -PAN_PITCH_LIMIT_RAD, PAN_PITCH_LIMIT_RAD);
  }

  public resetPan(): void {
    this.panYaw = this.panPitch = this.panTYaw = this.panTPitch = 0;
    this.panHold = false;
  }

  public updatePan(dt: number): void {
    if (!this.panHold) {
      const k = 1 - Math.exp(-PAN_SPRINGBACK_RATE * dt);
      this.panTYaw -= this.panTYaw * k;
      this.panTPitch -= this.panTPitch * k;
    }
    const s = 1 - Math.exp(-PAN_FOLLOW_RATE * dt);
    let ey = this.panTYaw - this.panYaw;
    while (ey > Math.PI) ey -= Math.PI * 2;
    while (ey < -Math.PI) ey += Math.PI * 2;
    this.panYaw += ey * s;
    this.panPitch += (this.panTPitch - this.panPitch) * s;
  }

  public resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.cx = w / 2;
    this.cy = h / 2;
  }

  public setViewScale(mult: number): void {
    this.far = FAR_CLIP_M * mult;
    this.fogStart = FOG_START_M * mult;
    this.fogSpan = FOG_SPAN_M * mult;
  }

  public follow(plane: Plane, dt: number): void {
    this.updatePan(dt);
    this.F = plane.F;
    this.R = plane.R;
    this.U = plane.U;
    const cockpit = this.viewMode === 'cockpit';
    if (this.panYaw !== 0 || this.panPitch !== 0) {
      this.F = rotAxis(this.F, this.U, this.panYaw);
      this.R = rotAxis(this.R, this.U, this.panYaw);
      this.F = rotAxis(this.F, this.R, -this.panPitch);
      this.U = rotAxis(this.U, this.R, -this.panPitch);
    }
    this.focal =
      this.h *
      (cockpit
        ? COCKPIT_FOCAL_H
        : CHASE_FOCAL_H - (plane.v / FOCAL_SPEED_REF) * FOCAL_SPEED_SHRINK);
    let target: Vec3;
    if (cockpit) {
      target = [
        plane.x +
          this.F[0] * COCKPIT_FWD_M +
          this.U[0] * COCKPIT_UP_M +
          this.R[0] * this.panYaw * COCKPIT_PAN_SIDE,
        plane.y +
          this.F[1] * COCKPIT_FWD_M +
          this.U[1] * COCKPIT_UP_M +
          this.R[1] * this.panYaw * COCKPIT_PAN_SIDE,
        plane.z +
          this.F[2] * COCKPIT_FWD_M +
          this.U[2] * COCKPIT_UP_M +
          this.R[2] * this.panYaw * COCKPIT_PAN_SIDE,
      ];
    } else {
      target = [
        plane.x - this.F[0] * CHASE_BACK_M + this.U[0] * CHASE_UP_M,
        plane.y - this.F[1] * CHASE_BACK_M + this.U[1] * CHASE_UP_M,
        plane.z - this.F[2] * CHASE_BACK_M + this.U[2] * CHASE_UP_M,
      ];
    }
    if (!this.pos || cockpit) this.pos = target;
    else {
      const a = 1 - Math.exp(-CHASE_POS_FOLLOW_RATE * dt);
      const cp = this.pos;
      for (let i = 0; i < 3; i++) cp[i] += (target[i] - cp[i]) * a;
    }
  }

  public updateShake(dt: number): void {
    this.sx = 0;
    this.sy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * SHAKE_DECAY_RATE);
      this.sx = (this.rand() * 2 - 1) * SHAKE_MAX_PX * this.shake;
      this.sy = (this.rand() * 2 - 1) * SHAKE_MAX_PX * this.shake;
    }
  }

  public project(p: Vec3): Vec3 | null {
    const cam = this.pos;
    if (!cam) return null;
    const dx = p[0] - cam[0],
      dy = p[1] - cam[1],
      dz = p[2] - cam[2];
    const zc = dx * this.F[0] + dy * this.F[1] + dz * this.F[2];
    if (zc < MIN_DRAW_DIST_M) return null;
    const xc = dx * this.R[0] + dy * this.R[1] + dz * this.R[2];
    const yc = dx * this.U[0] + dy * this.U[1] + dz * this.U[2];
    const s = this.focal / zc;
    return [this.cx + this.sx + xc * s, this.cy + this.sy - yc * s, zc];
  }

  public fogT(d: number): number {
    const t = (d - this.fogStart) / this.fogSpan;
    return t < 0 ? 0 : t > FOG_MAX_T ? FOG_MAX_T : t;
  }

  public buildView(): Matrix4 {
    const c = this.pos!;
    const R = this.R,
      U = this.U,
      F = this.F;
    return new Float32Array([
      R[0],
      U[0],
      -F[0],
      0,
      R[1],
      U[1],
      -F[1],
      0,
      R[2],
      U[2],
      -F[2],
      0,
      -dot(R, c),
      -dot(U, c),
      dot(F, c),
      1,
    ]);
  }

  public buildProj(): Matrix4 {
    const f = (2 * this.focal) / this.h,
      a = this.w / this.h,
      zn = NEAR_CLIP_M,
      zf = this.far;
    return new Float32Array([
      f / a,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      (zf + zn) / (zn - zf),
      -1,
      0,
      0,
      (2 * zf * zn) / (zn - zf),
      0,
    ]);
  }
}
