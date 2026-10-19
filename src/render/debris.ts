import type { Vec3 } from '../core/types.ts';

export interface Shard {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  spinY: number;
  spinP: number;
  spinR: number;
  len: number;
  wid: number;
  col: Vec3;
  life: number;
  grounded: boolean;
}

export const SHARD_COUNT = 26;
const GRAV_M_S2 = 9.8;
const AIR_DRAG = 0.3;
const BOUNCE_REST = 0.35;
const SLIDE_REST = 0.55;
const STOP_VY_M_S = 2.5;
const SHARD_LIFE_BASE_S = 7;
const SHARD_LIFE_VAR_S = 6;
const SHARD_LIFT_M = 0.12;
const SHARD_LIST_MAX = 80;

const SHARD_COLS: Vec3[] = [
  [216, 52, 52],
  [240, 242, 246],
  [72, 76, 82],
  [72, 118, 175],
  [60, 62, 68],
  [238, 238, 242],
];

export class DebrisSystem {
  public list: Shard[] = [];

  public burst(x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    for (let i = 0; i < SHARD_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 6 + Math.random() * 20;
      const inherit = 0.45 + Math.random() * 0.5;
      this.list.push({
        x: x + (Math.random() * 2 - 1) * 3,
        y: y + Math.random() * 2,
        z: z + (Math.random() * 2 - 1) * 3,
        vx: vx * inherit + Math.cos(a) * sp,
        vy: vy * inherit + 4 + Math.random() * 16,
        vz: vz * inherit + Math.sin(a) * sp,
        yaw: Math.random() * Math.PI * 2,
        pitch: Math.random() * Math.PI * 2,
        roll: Math.random() * Math.PI * 2,
        spinY: (Math.random() * 2 - 1) * 8,
        spinP: (Math.random() * 2 - 1) * 8,
        spinR: (Math.random() * 2 - 1) * 8,
        len: 0.5 + Math.random() * 1.6,
        wid: 0.25 + Math.random() * 0.8,
        col: SHARD_COLS[i % SHARD_COLS.length],
        life: SHARD_LIFE_BASE_S + Math.random() * SHARD_LIFE_VAR_S,
        grounded: false,
      });
    }
    if (this.list.length > SHARD_LIST_MAX) this.list.splice(0, this.list.length - SHARD_LIST_MAX);
  }

  public update(dt: number, ground: (x: number, z: number) => number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      if (s.grounded) continue;
      s.vy -= GRAV_M_S2 * dt;
      const d = Math.max(0, 1 - AIR_DRAG * dt);
      s.vx *= d;
      s.vz *= d;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.yaw += s.spinY * dt;
      s.pitch += s.spinP * dt;
      s.roll += s.spinR * dt;
      const floor = ground(s.x, s.z) + SHARD_LIFT_M;
      if (s.y < floor && s.vy < 0) {
        s.y = floor;
        if (-s.vy < STOP_VY_M_S) {
          s.grounded = true;
          s.vx = 0;
          s.vy = 0;
          s.vz = 0;
          s.spinY = 0;
          s.spinP = 0;
          s.spinR = 0;
          s.pitch = 0;
          s.roll = 0;
        } else {
          s.vy = -s.vy * BOUNCE_REST;
          s.vx *= SLIDE_REST;
          s.vz *= SLIDE_REST;
          s.spinY *= 0.5;
          s.spinP *= 0.5;
          s.spinR *= 0.5;
        }
      }
    }
  }

  public clear(): void {
    this.list.length = 0;
  }
}
