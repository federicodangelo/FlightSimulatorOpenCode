import { dot } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Vec3 } from './types.ts';

export type ViewMode = 'chase' | 'cockpit';

export class Camera {
  pos: Vec3 | null = null;
  F: Vec3 = [0, 0, 1];
  R: Vec3 = [1, 0, 0];
  U: Vec3 = [0, 1, 0];
  focal = 0;
  w = 0;
  h = 0;
  cx = 0;
  cy = 0;
  sx = 0;
  sy = 0;
  shake = 0;
  viewMode: ViewMode = 'chase';

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.cx = w / 2;
    this.cy = h / 2;
  }

  follow(plane: Plane, dt: number): void {
    this.F = plane.F;
    this.R = plane.R;
    this.U = plane.U;
    const cockpit = this.viewMode === 'cockpit';
    this.focal = this.h * (cockpit ? 1.35 : 1.12 - (plane.v / 120) * 0.1);
    let target: Vec3;
    if (cockpit) {
      target = [
        plane.x + this.F[0] * 1.0 + this.U[0] * 0.9,
        plane.y + this.F[1] * 1.0 + this.U[1] * 0.9,
        plane.z + this.F[2] * 1.0 + this.U[2] * 0.9,
      ];
    } else {
      target = [
        plane.x - this.F[0] * 26 + this.U[0] * 7,
        plane.y - this.F[1] * 26 + this.U[1] * 7,
        plane.z - this.F[2] * 26 + this.U[2] * 7,
      ];
    }
    if (!this.pos) this.pos = target;
    else {
      const rate = cockpit ? 30 : 10;
      const cp = this.pos;
      for (let i = 0; i < 3; i++) cp[i] += (target[i] - cp[i]) * Math.min(1, rate * dt);
    }
  }

  updateShake(dt: number): void {
    this.sx = 0;
    this.sy = 0;
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      this.sx = (Math.random() * 2 - 1) * 16 * this.shake;
      this.sy = (Math.random() * 2 - 1) * 16 * this.shake;
    }
  }

  project(p: Vec3): [number, number, number] | null {
    const cam = this.pos;
    if (!cam) return null;
    const dx = p[0] - cam[0],
      dy = p[1] - cam[1],
      dz = p[2] - cam[2];
    const zc = dx * this.F[0] + dy * this.F[1] + dz * this.F[2];
    if (zc < 1) return null;
    const xc = dx * this.R[0] + dy * this.R[1] + dz * this.R[2];
    const yc = dx * this.U[0] + dy * this.U[1] + dz * this.U[2];
    const s = this.focal / zc;
    return [this.cx + this.sx + xc * s, this.cy + this.sy - yc * s, zc];
  }

  fogT(d: number): number {
    const t = (d - 1800) / 6500;
    return t < 0 ? 0 : t > 0.92 ? 0.92 : t;
  }

  buildView(): Float32Array {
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

  buildProj(): Float32Array {
    const f = (2 * this.focal) / this.h,
      a = this.w / this.h,
      zn = 2,
      zf = 12000;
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
