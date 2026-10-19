import { cross, dot, norm } from './noise.ts';
import type { Vec3 } from './types.ts';

export interface RigidBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  F: Vec3;
  R: Vec3;
  U: Vec3;
  pB: number;
  qB: number;
  rB: number;
}

export function rotateVec(a: Vec3, wx: number, wy: number, wz: number, dt: number): Vec3 {
  return [
    a[0] + (wy * a[2] - wz * a[1]) * dt,
    a[1] + (wz * a[0] - wx * a[2]) * dt,
    a[2] + (wx * a[1] - wy * a[0]) * dt,
  ];
}

export function rotateBody(b: RigidBody, wx: number, wy: number, wz: number, dt: number): void {
  b.F = rotateVec(b.F, wx, wy, wz, dt);
  b.R = rotateVec(b.R, wx, wy, wz, dt);
}

export function alignAxes(b: { F: Vec3; R: Vec3; U: Vec3 }): void {
  b.F = norm(b.F);
  const d = dot(b.F, b.R);
  b.R = norm([b.R[0] - b.F[0] * d, b.R[1] - b.F[1] * d, b.R[2] - b.F[2] * d]);
  b.U = cross(b.F, b.R);
}

export function integrateVelocity(
  b: RigidBody,
  fx: number,
  fy: number,
  fz: number,
  dt: number,
): void {
  b.vx += fx * dt;
  b.vy += fy * dt;
  b.vz += fz * dt;
}

export function integratePosition(b: RigidBody, dt: number): void {
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
}

export interface PoseSample {
  x: number;
  y: number;
  z: number;
  F: Vec3;
  R: Vec3;
  U: Vec3;
}

export function blendPose(prev: PoseSample, cur: PoseSample, alpha: number): PoseSample {
  const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  const l = (p: number, c: number) => p + (c - p) * a;
  const out: PoseSample = {
    x: l(prev.x, cur.x),
    y: l(prev.y, cur.y),
    z: l(prev.z, cur.z),
    F: [l(prev.F[0], cur.F[0]), l(prev.F[1], cur.F[1]), l(prev.F[2], cur.F[2])],
    R: [l(prev.R[0], cur.R[0]), l(prev.R[1], cur.R[1]), l(prev.R[2], cur.R[2])],
    U: [l(prev.U[0], cur.U[0]), l(prev.U[1], cur.U[1]), l(prev.U[2], cur.U[2])],
  };
  alignAxes(out);
  return out;
}
