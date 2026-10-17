import type { Plane } from './plane.ts';
import type { Cloud, CloudPuff, Flock, FogBank, RainZone } from './types.ts';

export class Weather {
  height: (x: number, z: number) => number;
  clouds: Cloud[] = [];
  shadowCircles: Float32Array;
  shadowCells: Map<number, number[]> = new Map();
  flocks: Flock[] = [];
  zones: RainZone[] = [];
  fogs: FogBank[] = [];
  t = 0;

  constructor(height: (x: number, z: number) => number) {
    this.height = height;
    for (let i = 0; i < 70; i++) {
      const x = (Math.random() * 2 - 1) * 3200;
      const z = (Math.random() * 2 - 1) * 3200;
      const y = 800 + Math.random() * 600;
      const puffs: CloudPuff[] = [];
      const n = 3 + Math.floor(Math.random() * 3);
      for (let j = 0; j < n; j++) {
        puffs.push({
          dx: (Math.random() * 2 - 1) * 110,
          dy: (Math.random() * 2 - 1) * 25,
          dz: (Math.random() * 2 - 1) * 110,
          r: 55 + Math.random() * 60,
        });
      }
      this.clouds.push({ x, y, z, puffs });
    }
    const circ: number[] = [];
    for (const c of this.clouds)
      for (const p of c.puffs) circ.push(c.x + p.dx, c.z + p.dz, p.r * 0.9);
    this.shadowCircles = new Float32Array(circ);
    for (let i = 0; i < circ.length; i += 3) {
      const key = Math.floor(circ[i] / 512) * 8192 + Math.floor(circ[i + 1] / 512);
      let list = this.shadowCells.get(key);
      if (!list) {
        list = [];
        this.shadowCells.set(key, list);
      }
      list.push(i / 3);
    }
    for (let i = 0; i < 4; i++) {
      const n = 7 + Math.floor(Math.random() * 6);
      const ph: number[] = [];
      for (let j = 0; j < n; j++) ph.push(Math.random() * Math.PI * 2);
      this.flocks.push({
        x: (Math.random() * 2 - 1) * 2800,
        z: (Math.random() * 2 - 1) * 2800,
        y: 250 + Math.random() * 650,
        a: Math.random() * Math.PI * 2,
        spd: 14 + Math.random() * 10,
        n,
        ph,
      });
    }
    for (let i = 0; i < 2; i++) {
      const zx = (Math.random() * 2 - 1) * 2600,
        zz = (Math.random() * 2 - 1) * 2600;
      const zr = 700 + Math.random() * 400;
      this.zones.push({ x: zx, z: zz, r: zr });
      const nf = 8 + Math.floor(Math.random() * 5);
      for (let j = 0; j < nf; j++) {
        const a = Math.random() * Math.PI * 2,
          d = Math.random() * zr;
        const fx = zx + Math.cos(a) * d,
          fz = zz + Math.sin(a) * d;
        this.fogs.push({
          x: fx,
          y: Math.max(this.height(fx, fz), 0) + 60 + Math.random() * 260,
          z: fz,
          r: 140 + Math.random() * 180,
        });
      }
    }
  }

  update(dt: number, plane: Plane): void {
    this.t += dt;
    for (const f of this.flocks) {
      f.a += Math.sin(this.t * 0.4 + f.x * 0.001) * 0.25 * dt;
      f.x += Math.cos(f.a) * f.spd * dt;
      f.z += Math.sin(f.a) * f.spd * dt;
      const fx = f.x - plane.x,
        fz = f.z - plane.z;
      if (fx * fx + fz * fz > 4500 * 4500) {
        const a2 = Math.random() * Math.PI * 2,
          d2 = 1500 + Math.random() * 1200;
        f.x = plane.x + Math.cos(a2) * d2;
        f.z = plane.z + Math.sin(a2) * d2;
        f.y = Math.max(this.height(f.x, f.z), 0) + 150 + Math.random() * 500;
        f.a = Math.atan2(plane.z - f.z, plane.x - f.x) + (Math.random() - 0.5) * 1.2;
      }
    }
  }
}
