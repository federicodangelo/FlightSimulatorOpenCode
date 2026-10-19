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

export function alignAxes(b: RigidBody): void {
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
