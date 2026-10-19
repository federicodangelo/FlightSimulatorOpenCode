import type { Plane } from './plane.ts';
import type { Cloud, CloudPuff, Flock, FogBank, RainDrop, RainZone, Storm, Vec2 } from './types.ts';

export class Weather {
  height: (x: number, z: number) => number;
  clouds: Cloud[] = [];
  shadowCircles: Float32Array = new Float32Array(0);
  shadowCells: Map<number, number[]> = new Map();
  flocks: Flock[] = [];
  zones: RainZone[] = [];
  fogs: FogBank[] = [];
  storms: Storm[] = [];
  windDir = 0;
  windSpd = 0;
  t = 0;

  constructor(height: (x: number, z: number) => number) {
    this.height = height;
    this.windDir = Math.random() * Math.PI * 2;
    this.windSpd = 2 + Math.random() * 10;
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
    this.buildShadows();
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
    for (let i = 0; i < 3; i++) {
      const zx = (Math.random() * 2 - 1) * 2600,
        zz = (Math.random() * 2 - 1) * 2600;
      const zr = 700 + Math.random() * 400;
      const fogFrom = this.fogs.length;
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
      this.zones.push({ x: zx, z: zz, r: zr, fogFrom, fogCount: nf, drops: [] });
    }
    for (let i = 0; i < 3; i++) {
      this.storms.push({
        x: (Math.random() * 2 - 1) * 2600,
        z: (Math.random() * 2 - 1) * 2600,
        r: 650 + Math.random() * 400,
        core: 300 + Math.random() * 150,
        drops: [],
      });
    }
  }

  windVec(): Vec2 {
    return [Math.sin(this.windDir) * this.windSpd, Math.cos(this.windDir) * this.windSpd];
  }

  stormAt(x: number, z: number): Storm | null {
    let best: Storm | null = null;
    let bd = Infinity;
    for (const s of this.storms) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < s.r && d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  humidity(x: number, z: number, y: number): number {
    let h = 0.35 + 0.3 * Math.sin(x * 0.00035) * Math.cos(z * 0.00035);
    if (y > 1500) h += 0.25;
    for (const zn of this.zones) {
      const dx = x - zn.x,
        dz = z - zn.z;
      if (dx * dx + dz * dz < zn.r * zn.r) {
        h += 0.4;
        break;
      }
    }
    return Math.min(1, Math.max(0, h));
  }

  private buildShadows(): void {
    const circ: number[] = [];
    for (const c of this.clouds)
      for (const p of c.puffs) circ.push(c.x + p.dx, c.z + p.dz, p.r * 0.9);
    this.shadowCircles = new Float32Array(circ);
    this.shadowCells = new Map();
    for (let i = 0; i < circ.length; i += 3) {
      const key = Math.floor(circ[i] / 512) * 8192 + Math.floor(circ[i + 1] / 512);
      let list = this.shadowCells.get(key);
      if (!list) {
        list = [];
        this.shadowCells.set(key, list);
      }
      list.push(i / 3);
    }
  }

  update(dt: number, plane: Plane): void {
    this.t += dt;
    const [wx, wz] = this.windVec();
    for (const c of this.clouds) {
      c.x += wx * dt;
      c.z += wz * dt;
      if (c.x > 3400) c.x -= 6800;
      else if (c.x < -3400) c.x += 6800;
      if (c.z > 3400) c.z -= 6800;
      else if (c.z < -3400) c.z += 6800;
    }
    this.buildShadows();
    for (const zn of this.zones) {
      zn.x += wx * 0.3 * dt;
      zn.z += wz * 0.3 * dt;
      const zx = zn.x - plane.x,
        zz = zn.z - plane.z;
      if (zx * zx + zz * zz > 5200 * 5200) {
        const a = Math.random() * Math.PI * 2,
          d = 1800 + Math.random() * 1800;
        const nx = plane.x + Math.cos(a) * d,
          nz = plane.z + Math.sin(a) * d;
        const mx = nx - zn.x,
          mz = nz - zn.z;
        zn.x = nx;
        zn.z = nz;
        for (let j = zn.fogFrom; j < zn.fogFrom + zn.fogCount; j++) {
          this.fogs[j].x += mx;
          this.fogs[j].z += mz;
        }
      }
    }
    for (const s of this.storms) {
      s.x += wx * 0.25 * dt;
      s.z += wz * 0.25 * dt;
      const sx = s.x - plane.x,
        sz = s.z - plane.z;
      if (sx * sx + sz * sz > 6000 * 6000) {
        const a = Math.random() * Math.PI * 2,
          d = 2000 + Math.random() * 2000;
        s.x = plane.x + Math.cos(a) * d;
        s.z = plane.z + Math.sin(a) * d;
      }
    }
    for (const zn of this.zones) {
      const dx = plane.x - zn.x,
        dz = plane.z - zn.z;
      const near = zn.r + 500;
      if (dx * dx + dz * dz > near * near) continue;
      this.maintainDrops(zn.drops, plane, dt, wx, wz, zn.x, zn.z, zn.r, 260, 60, 92, 150);
    }
    for (const st of this.storms) {
      const rr = st.core;
      const dx = plane.x - st.x,
        dz = plane.z - st.z;
      const near = rr + 500;
      if (dx * dx + dz * dz > near * near) continue;
      this.maintainDrops(st.drops, plane, dt, wx, wz, st.x, st.z, rr, 300, 88, 128, 220);
    }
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

  private maintainDrops(
    drops: RainDrop[],
    plane: Plane,
    dt: number,
    wx: number,
    wz: number,
    cx: number,
    cz: number,
    cr: number,
    box: number,
    spdMin: number,
    spdMax: number,
    count: number,
  ): void {
    while (drops.length < count) drops.push({ x: 0, y: 0, z: 0, spd: 0 });
    const outR = (cr + 30) * (cr + 30);
    const maxR = Math.max(cr - 20, 0);
    for (const d of drops) {
      if (d.spd > 0) {
        d.x += wx * dt;
        d.z += wz * dt;
        d.y -= d.spd * dt;
      }
      const zx = d.x - cx,
        zz = d.z - cz;
      if (d.spd === 0 || zx * zx + zz * zz > outR || d.y < this.height(d.x, d.z)) {
        const a = Math.random() * Math.PI * 2,
          rr = Math.sqrt(Math.random()) * box;
        let px = plane.x + Math.cos(a) * rr,
          pz = plane.z + Math.sin(a) * rr;
        const dxc = px - cx,
          dzc = pz - cz;
        const dist = Math.hypot(dxc, dzc);
        if (dist > maxR) {
          px = cx + (dxc / dist) * maxR;
          pz = cz + (dzc / dist) * maxR;
        }
        d.x = px;
        d.z = pz;
        d.y = plane.y + 70 - Math.random() * 130;
        d.spd = spdMin + Math.random() * (spdMax - spdMin);
      }
    }
  }
}
