import { terrainHeight } from './noise.ts';
import type { Plane } from './plane.ts';
import type { Cloud, CloudPuff, Ring } from './types.ts';

export class World {
  clouds: Cloud[] = [];
  rings: Ring[] = [];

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
    for (let i = 0; i < 10; i++) {
      const r = {} as Ring;
      this.spawnRing(r, plane);
      this.rings.push(r);
    }
  }

  spawnRing(r: Ring, plane: Plane) {
    const a = Math.random() * Math.PI * 2,
      d = 700 + Math.random() * 2000;
    r.x = plane.x + Math.cos(a) * d;
    r.z = plane.z + Math.sin(a) * d;
    r.y = Math.max(terrainHeight(r.x, r.z), 0) + 200 + Math.random() * 450;
    const na = Math.random() * Math.PI * 2;
    r.nx = Math.sin(na);
    r.nz = Math.cos(na);
    r.r = 70;
    r.flash = 0;
  }

  update(dt: number, plane: Plane): boolean {
    let passed = false;
    for (const r of this.rings) {
      if (r.flash > 0) r.flash -= dt;
      const dx = plane.x - r.x,
        dz = plane.z - r.z;
      const dd = dx * r.nx + dz * r.nz;
      if (Math.abs(dd) < Math.max(12, plane.v * dt * 1.3)) {
        const px = dx - dd * r.nx,
          pz = dz - dd * r.nz;
        if (Math.hypot(px, pz) < r.r && r.flash <= 0) {
          r.flash = 1.5;
          this.spawnRing(r, plane);
          passed = true;
        }
      }
    }
    return passed;
  }
}
