import { terrainHeight } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Cloud, CloudPuff, Ring } from './types.ts';

export const RING_PTS = [1, 2, 3, 5];

export class World {
  clouds: Cloud[] = [];
  rings: Ring[] = [];
  shadowCircles: Float32Array;
  shadowCells: Map<number, number[]> = new Map();
  t = 0;
  private chainLeft = 0;
  private chainA = 0;
  private chainX = 0;
  private chainZ = 0;
  private chainSide = 1;

  constructor(plane: Plane) {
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
    for (let i = 0; i < 10; i++) {
      const r = {} as Ring;
      this.spawnRing(r, plane);
      this.rings.push(r);
    }
  }

  private placeRing(r: Ring, kind: number) {
    r.kind = kind;
    r.r = kind === 2 ? 45 : 70;
    r.y = Math.max(terrainHeight(r.x, r.z), 0) + 200 + Math.random() * 450;
    if (kind === 3) r.y = Math.max(terrainHeight(r.x, r.z), 0) + 300 + Math.random() * 300;
    r.baseY = r.y;
    r.amp = kind === 1 ? 120 + Math.random() * 140 : 0;
    r.spd = 0.5 + Math.random() * 0.6;
    r.ph = Math.random() * Math.PI * 2;
    r.flash = 0;
  }

  spawnRing(r: Ring, plane: Plane) {
    if (this.chainLeft > 0) {
      this.chainLeft--;
      this.chainA += (Math.random() - 0.5) * 0.35;
      this.chainX += Math.cos(this.chainA) * 550;
      this.chainZ += Math.sin(this.chainA) * 550;
      this.chainSide *= -1;
      r.x = this.chainX + Math.cos(this.chainA + Math.PI / 2) * 210 * this.chainSide;
      r.z = this.chainZ + Math.sin(this.chainA + Math.PI / 2) * 210 * this.chainSide;
      r.nx = Math.cos(this.chainA);
      r.nz = Math.sin(this.chainA);
      this.placeRing(r, Math.random() < 0.4 ? 2 : 0);
      return;
    }
    if (Math.random() < 0.35) {
      this.chainLeft = 3;
      this.chainA = Math.random() * Math.PI * 2;
      const d = 900 + Math.random() * 600;
      this.chainX = plane.x + Math.cos(this.chainA) * d;
      this.chainZ = plane.z + Math.sin(this.chainA) * d;
      this.chainSide = 1;
      this.spawnRing(r, plane);
      return;
    }
    const a = Math.random() * Math.PI * 2,
      d = 700 + Math.random() * 2000;
    r.x = plane.x + Math.cos(a) * d;
    r.z = plane.z + Math.sin(a) * d;
    const na = Math.random() * Math.PI * 2;
    r.nx = Math.sin(na);
    r.nz = Math.cos(na);
    const roll = Math.random();
    const kind = roll < 0.15 ? 1 : roll < 0.27 ? 2 : roll < 0.36 ? 3 : 0;
    this.placeRing(r, kind);
  }

  update(dt: number, plane: Plane): number {
    this.t += dt;
    let pts = 0;
    for (const r of this.rings) {
      if (r.flash > 0) r.flash -= dt;
      if (r.amp > 0) r.y = r.baseY + Math.sin(this.t * r.spd + r.ph) * r.amp;
      const dx = plane.x - r.x,
        dz = plane.z - r.z;
      const dd = dx * r.nx + dz * r.nz;
      if (Math.abs(dd) < Math.max(12, plane.v * dt * 1.3)) {
        const px = dx - dd * r.nx,
          pz = dz - dd * r.nz;
        if (Math.hypot(px, pz) < r.r && r.flash <= 0) {
          r.flash = 1.5;
          this.spawnRing(r, plane);
          pts += RING_PTS[r.kind];
        }
      }
    }
    return pts;
  }
}
