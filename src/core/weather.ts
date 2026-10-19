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
          dx: (Math.random() * 2 - 1) * 250,
          dy: (Math.random() * 2 - 1) * 40,
          dz: (Math.random() * 2 - 1) * 250,
          r: 120 + Math.random() * 140,
        });
      }
      this.clouds.push({ x, y, z, puffs });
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
      const zr = 2000 + Math.random() * 1500;
      const [zx, zz] = this.findSpawn(0, 0, zr, zr + 1500, zr + 3000);
      const fogFrom = this.fogs.length;
      const nf = 8 + Math.floor(Math.random() * 5);
      for (let j = 0; j < nf; j++) {
        const a = Math.random() * Math.PI * 2,
          d = Math.random() * zr * 0.8;
        const fx = zx + Math.cos(a) * d,
          fz = zz + Math.sin(a) * d;
        this.fogs.push({
          x: fx,
          y: Math.max(this.height(fx, fz), 0) + 60 + Math.random() * 260,
          z: fz,
          r: 400 + Math.random() * 500,
        });
      }
      const deck = this.makeDeck(
        zx,
        zz,
        1300 + Math.random() * 400,
        6 + Math.floor(Math.random() * 3),
        220 + Math.random() * 180,
        zr * 0.55,
      );
      this.zones.push({ x: zx, z: zz, r: zr, fogFrom, fogCount: nf, drops: [], deck });
    }
    for (let i = 0; i < 2; i++) {
      const r = 2500 + Math.random() * 2000;
      const core = 800 + Math.random() * 700;
      const [sx, sz] = this.findSpawn(0, 0, r, r + 2000, r + 4000);
      const deck = this.makeDeck(
        sx,
        sz,
        1700 + Math.random() * 400,
        8 + Math.floor(Math.random() * 4),
        300 + Math.random() * 250,
        core * 0.75,
      );
      this.storms.push({ x: sx, z: sz, r, core, drops: [], deck });
    }
    this.relaxSpacing();
    this.buildShadows();
  }

  private makeDeck(
    x: number,
    z: number,
    y: number,
    n: number,
    puffR: number,
    spread: number,
  ): Cloud {
    const puffs: CloudPuff[] = [];
    for (let j = 0; j < n; j++) {
      const a = Math.random() * Math.PI * 2,
        d = Math.sqrt(Math.random()) * spread;
      puffs.push({
        dx: Math.cos(a) * d,
        dy: (Math.random() * 2 - 1) * 40,
        dz: Math.sin(a) * d,
        r: puffR * (0.7 + Math.random() * 0.6),
      });
    }
    return { x, y, z, puffs };
  }

  private static MIN_GAP = 1000;

  private minGap(x: number, z: number, r: number, skip?: RainZone | Storm): number {
    let gap = Infinity;
    for (const zn of this.zones)
      if (zn !== skip) gap = Math.min(gap, Math.hypot(x - zn.x, z - zn.z) - r - zn.r);
    for (const s of this.storms)
      if (s !== skip) gap = Math.min(gap, Math.hypot(x - s.x, z - s.z) - r - s.r);
    return gap;
  }

  private findSpawn(
    cx: number,
    cz: number,
    r: number,
    dMin: number,
    dMax: number,
    skip?: RainZone | Storm,
  ): Vec2 {
    let best: Vec2 = [cx + dMin, cz];
    let bestGap = -Infinity;
    const consider = (x: number, z: number): boolean => {
      const gap = this.minGap(x, z, r, skip);
      if (gap >= Weather.MIN_GAP) {
        best = [x, z];
        return true;
      }
      if (gap > bestGap) {
        bestGap = gap;
        best = [x, z];
      }
      return false;
    };
    for (let ai = 0; ai < 72; ai++) {
      const a = ((ai + Math.random() * 0.5) / 72) * Math.PI * 2;
      for (let di = 0; di < 4; di++) {
        const d = dMin + ((di + Math.random()) / 4) * (dMax - dMin);
        if (consider(cx + Math.cos(a) * d, cz + Math.sin(a) * d)) return best;
      }
    }
    const blockers: { x: number; z: number }[] = [];
    for (const zn of this.zones) if (zn !== skip) blockers.push({ x: zn.x, z: zn.z });
    for (const s of this.storms) if (s !== skip) blockers.push({ x: s.x, z: s.z });
    for (const b of blockers) {
      const ul = Math.hypot(cx - b.x, cz - b.z) || 1;
      const ux = (cx - b.x) / ul,
        uz = (cz - b.z) / ul;
      for (const d of [dMax, (dMin + dMax) / 2, dMin])
        if (consider(cx + ux * d, cz + uz * d)) return best;
    }
    let [x, z] = best;
    for (let it = 0; it < 8; it++) {
      let worst = Infinity,
        bx = 0,
        bz = 0;
      for (const zn of this.zones) {
        if (zn === skip) continue;
        const g = Math.hypot(x - zn.x, z - zn.z) - r - zn.r;
        if (g < worst) {
          worst = g;
          bx = zn.x;
          bz = zn.z;
        }
      }
      for (const s of this.storms) {
        if (s === skip) continue;
        const g = Math.hypot(x - s.x, z - s.z) - r - s.r;
        if (g < worst) {
          worst = g;
          bx = s.x;
          bz = s.z;
        }
      }
      if (worst >= Weather.MIN_GAP) break;
      const ul = Math.hypot(cx - bx, cz - bz) || 1;
      const ux = (cx - bx) / ul,
        uz = (cz - bz) / ul;
      for (const d of [dMax, (dMin + dMax) / 2, dMin]) consider(cx + ux * d, cz + uz * d);
      [x, z] = best;
    }
    return best;
  }

  private moveFeature(f: RainZone | Storm, dx: number, dz: number): void {
    f.x += dx;
    f.z += dz;
    f.deck.x = f.x;
    f.deck.z = f.z;
    if ('fogFrom' in f)
      for (let j = f.fogFrom; j < f.fogFrom + f.fogCount; j++) {
        this.fogs[j].x += dx;
        this.fogs[j].z += dz;
      }
  }

  private relaxSpacing(): void {
    const feats: (RainZone | Storm)[] = [...this.zones, ...this.storms];
    for (let it = 0; it < 64; it++) {
      let worst = 0,
        wi = -1,
        wj = -1;
      for (let i = 0; i < feats.length; i++)
        for (let j = i + 1; j < feats.length; j++) {
          const g =
            Math.hypot(feats[i].x - feats[j].x, feats[i].z - feats[j].z) - feats[i].r - feats[j].r;
          if (g < Weather.MIN_GAP && g < worst) {
            worst = g;
            wi = i;
            wj = j;
          }
        }
      if (wi < 0) break;
      const a = feats[wi],
        b = feats[wj];
      const d = Math.hypot(a.x - b.x, a.z - b.z) || 1;
      const push = (Weather.MIN_GAP - worst) / 2 + 2;
      const ux = (a.x - b.x) / d,
        uz = (a.z - b.z) / d;
      this.moveFeature(a, ux * push, uz * push);
      this.moveFeature(b, -ux * push, -uz * push);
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
    for (const zn of this.zones)
      for (const p of zn.deck.puffs) circ.push(zn.deck.x + p.dx, zn.deck.z + p.dz, p.r * 0.9);
    for (const s of this.storms)
      for (const p of s.deck.puffs) circ.push(s.deck.x + p.dx, s.deck.z + p.dz, p.r * 0.9);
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
    for (const zn of this.zones) {
      zn.x += wx * 0.3 * dt;
      zn.z += wz * 0.3 * dt;
      zn.deck.x = zn.x;
      zn.deck.z = zn.z;
      const zx = zn.x - plane.x,
        zz = zn.z - plane.z;
      if (zx * zx + zz * zz > (zn.r + 3600) * (zn.r + 3600)) {
        const [nx, nz] = this.findSpawn(plane.x, plane.z, zn.r, zn.r + 1500, zn.r + 3000, zn);
        const mx = nx - zn.x,
          mz = nz - zn.z;
        zn.x = nx;
        zn.z = nz;
        zn.deck.x = nx;
        zn.deck.z = nz;
        for (let j = zn.fogFrom; j < zn.fogFrom + zn.fogCount; j++) {
          this.fogs[j].x += mx;
          this.fogs[j].z += mz;
        }
      }
    }
    for (const s of this.storms) {
      s.x += wx * 0.25 * dt;
      s.z += wz * 0.25 * dt;
      s.deck.x = s.x;
      s.deck.z = s.z;
      const sx = s.x - plane.x,
        sz = s.z - plane.z;
      if (sx * sx + sz * sz > (s.r + 4200) * (s.r + 4200)) {
        const [nx, nz] = this.findSpawn(plane.x, plane.z, s.r, s.r + 2000, s.r + 3500, s);
        s.x = nx;
        s.z = nz;
        s.deck.x = nx;
        s.deck.z = nz;
      }
    }
    this.relaxSpacing();
    this.buildShadows();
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
