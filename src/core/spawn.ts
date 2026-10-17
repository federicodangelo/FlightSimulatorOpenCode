import { terrainHeight } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Ring } from './types.ts';

export class RingSpawner {
  height: (x: number, z: number) => number;
  private chainLeft = 0;
  private chainA = 0;
  private chainX = 0;
  private chainZ = 0;
  private chainSide = 1;

  constructor(height: (x: number, z: number) => number = terrainHeight) {
    this.height = height;
  }

  private placeRing(r: Ring, kind: number) {
    r.kind = kind;
    r.r = kind === 2 ? 45 : 70;
    r.y = Math.max(this.height(r.x, r.z), 0) + 200 + Math.random() * 450;
    if (kind === 3) r.y = Math.max(this.height(r.x, r.z), 0) + 300 + Math.random() * 300;
    r.baseY = r.y;
    r.amp = kind === 1 ? 120 + Math.random() * 140 : 0;
    r.spd = 0.5 + Math.random() * 0.6;
    r.ph = Math.random() * Math.PI * 2;
    r.flash = 0;
  }

  spawn(r: Ring, plane: Plane) {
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
      this.spawn(r, plane);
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
}
