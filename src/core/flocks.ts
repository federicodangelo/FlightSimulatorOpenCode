import type { Plane } from './plane.ts';
import type { Flock } from './types.ts';

const FLOCK_COUNT = 4;
const FLOCK_SEED_RADIUS_M = 2800;
const FLOCK_SEED_ALT_BASE_M = 250;
const FLOCK_SEED_ALT_SPAN_M = 650;
const FLOCK_SPEED_MIN = 14;
const FLOCK_SPEED_SPAN = 10;
const FLOCK_CULL_M = 4500;
const FLOCK_SPAWN_MIN_M = 1500;
const FLOCK_SPAWN_SPAN_M = 1200;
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

  constructor(
    height: (x: number, z: number) => number,
    rand: () => number = Math.random,
    px = 0,
    pz = 0,
  ) {
    this.height = height;
    this.rand = rand;
    for (let i = 0; i < FLOCK_COUNT; i++) {
      const n = 7 + Math.floor(this.rand() * 6);
      const ph: number[] = [];
      for (let j = 0; j < n; j++) ph.push(this.rand() * Math.PI * 2);
      const x = px + (this.rand() * 2 - 1) * FLOCK_SEED_RADIUS_M;
      const z = pz + (this.rand() * 2 - 1) * FLOCK_SEED_RADIUS_M;
      this.list.push({
        x,
        z,
        // Ground clearance, like spawnNear(): an absolute band would bury the
        // opening flocks inside any ridge taller than it.
        y:
          Math.max(this.height(x, z), 0) +
          FLOCK_SEED_ALT_BASE_M +
          this.rand() * FLOCK_SEED_ALT_SPAN_M,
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
    }
    const cullSq = FLOCK_CULL_M * FLOCK_CULL_M;
    this.list = this.list.filter((f) => {
      const fx = f.x - plane.x,
        fz = f.z - plane.z;
      return fx * fx + fz * fz <= cullSq;
    });
    while (this.list.length < FLOCK_COUNT) this.list.push(this.spawnNear(plane));
  }

  private spawnNear(plane: Plane): Flock {
    const n = 7 + Math.floor(this.rand() * 6);
    const ph: number[] = [];
    for (let j = 0; j < n; j++) ph.push(this.rand() * Math.PI * 2);
    const a = this.rand() * Math.PI * 2,
      d = FLOCK_SPAWN_MIN_M + this.rand() * FLOCK_SPAWN_SPAN_M;
    const x = plane.x + Math.cos(a) * d,
      z = plane.z + Math.sin(a) * d;
    return {
      x,
      z,
      y: Math.max(this.height(x, z), 0) + FLOCK_GROUND_CLEAR_M + this.rand() * FLOCK_GROUND_SPAN_M,
      a: Math.atan2(plane.z - z, plane.x - x) + (this.rand() - 0.5) * FLOCK_TURN_SPREAD,
      spd: FLOCK_SPEED_MIN + this.rand() * FLOCK_SPEED_SPAN,
      n,
      ph,
    };
  }
}
