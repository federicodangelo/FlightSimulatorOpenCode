import type { Particle, Vec2 } from '../core/types.ts';

export class ParticleSystem {
  public parts: Particle[] = [];

  public emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    kind: number,
  ): void {
    this.parts.push({ x, y, z, vx, vy, vz, life, max: life, r, kind });
  }

  public explode(x: number, y: number, z: number): void {
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 70;
      const kind = i < 14 ? 1 : 0;
      this.emit(
        x,
        y,
        z,
        Math.cos(a) * sp,
        Math.abs(Math.sin(a * 1.7)) * sp * 0.6 + (kind ? 12 : -4),
        Math.sin(a) * sp,
        0.5 + Math.random() * 1.1,
        5 + Math.random() * 10,
        kind,
      );
    }
  }

  public splash(x: number, y: number, z: number): void {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 14 + Math.random() * 46;
      this.emit(
        x + Math.cos(a) * (2 + Math.random() * 8),
        y + Math.random() * 2,
        z + Math.sin(a) * (2 + Math.random() * 8),
        Math.cos(a) * sp * 0.5,
        26 + Math.random() * 46,
        Math.sin(a) * sp * 0.5,
        0.7 + Math.random() * 0.9,
        6 + Math.random() * 12,
        0,
      );
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.emit(
        x + Math.cos(a) * 6,
        y + 1,
        z + Math.sin(a) * 6,
        Math.cos(a) * 18,
        6,
        Math.sin(a) * 18,
        1.2,
        10,
        0,
      );
    }
  }

  public vapor(x: number, y: number, z: number): void {
    this.emit(
      x,
      y,
      z,
      (Math.random() * 2 - 1) * 3,
      (Math.random() * 2 - 1) * 3,
      (Math.random() * 2 - 1) * 3,
      0.9,
      2.4,
      0,
    );
  }

  public update(dt: number, wind?: Vec2): void {
    const wx = wind ? wind[0] : 0;
    const wz = wind ? wind[1] : 0;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts.splice(i, 1);
        continue;
      }
      p.x += (p.vx + wx) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + wz) * dt;
      const d = Math.max(0, 1 - 1.1 * dt);
      p.vx *= d;
      p.vy *= d;
      p.vz *= d;
      if (p.kind === 0) p.vy += 3 * dt;
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  }

  public clear(): void {
    this.parts.length = 0;
  }
}
