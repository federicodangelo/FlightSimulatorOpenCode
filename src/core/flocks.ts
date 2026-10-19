import type { Plane } from './plane.ts';
import type { Flock } from './types.ts';

const FLOCK_COUNT = 4;
const FLOCK_SEED_RADIUS_M = 2800;
const FLOCK_ALT_BASE_M = 250;
const FLOCK_ALT_SPAN_M = 650;
const FLOCK_SPEED_MIN = 14;
const FLOCK_SPEED_SPAN = 10;
const FLOCK_RECENTRE_M = 4500;
const FLOCK_RESPAWN_MIN_M = 1500;
const FLOCK_RESPAWN_SPAN_M = 1200;
const FLOCK_GROUND_CLEAR_M = 150;
const FLOCK_GROUND_SPAN_M = 500;
const FLOCK_TURN_SPREAD = 1.2;
const FLOCK_WANDER_T = 0.4;
const FLOCK_WANDER_X = 0.001;
const FLOCK_WANDER_AMP = 0.25;

export class Flocks {
  public list: Flock[] = [];
  private height: (x: number, z: number) => number;
  private rand: () => number;
  public t = 0;

  constructor(height: (x: number, z: number) => number, rand: () => number = Math.random) {
    this.height = height;
    this.rand = rand;
    for (let i = 0; i < FLOCK_COUNT; i++) {
      const n = 7 + Math.floor(this.rand() * 6);
      const ph: number[] = [];
      for (let j = 0; j < n; j++) ph.push(this.rand() * Math.PI * 2);
      this.list.push({
        x: (this.rand() * 2 - 1) * FLOCK_SEED_RADIUS_M,
        z: (this.rand() * 2 - 1) * FLOCK_SEED_RADIUS_M,
        y: FLOCK_ALT_BASE_M + this.rand() * FLOCK_ALT_SPAN_M,
        a: this.rand() * Math.PI * 2,
        spd: FLOCK_SPEED_MIN + this.rand() * FLOCK_SPEED_SPAN,
        n,
        ph,
      });
    }
  }

  public update(dt: number, plane: Plane): void {
    this.t += dt;
    for (const f of this.list) {
      f.a += Math.sin(this.t * FLOCK_WANDER_T + f.x * FLOCK_WANDER_X) * FLOCK_WANDER_AMP * dt;
      f.x += Math.cos(f.a) * f.spd * dt;
      f.z += Math.sin(f.a) * f.spd * dt;
      const fx = f.x - plane.x,
        fz = f.z - plane.z;
      if (fx * fx + fz * fz > FLOCK_RECENTRE_M * FLOCK_RECENTRE_M) {
        const a2 = this.rand() * Math.PI * 2,
          d2 = FLOCK_RESPAWN_MIN_M + this.rand() * FLOCK_RESPAWN_SPAN_M;
        f.x = plane.x + Math.cos(a2) * d2;
        f.z = plane.z + Math.sin(a2) * d2;
        f.y =
          Math.max(this.height(f.x, f.z), 0) +
          FLOCK_GROUND_CLEAR_M +
          this.rand() * FLOCK_GROUND_SPAN_M;
        f.a = Math.atan2(plane.z - f.z, plane.x - f.x) + (this.rand() - 0.5) * FLOCK_TURN_SPREAD;
      }
    }
  }
}
