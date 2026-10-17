import { hash } from '../../core/noise.ts';
import type { Plane } from '../../core/plane.ts';
import type { World } from '../../core/world.ts';
import type { MeshCtx } from './common.ts';

export function buildRain(
  ctx: MeshCtx,
  world: World,
  plane: Plane,
  time: number,
  d: Float32Array,
  o: number,
): number {
  let budget = Math.floor((d.length - o) / 42);
  for (const zn of world.zones) {
    const dx = plane.x - zn.x,
      dz = plane.z - zn.z;
    if (dx * dx + dz * dz > zn.r * zn.r) continue;
    const n = Math.min(150, budget);
    if (n <= 0) break;
    budget -= n;
    for (let i = 0; i < n; i++) {
      const hx = hash(i, 1.7) * 2 - 1,
        hz = hash(i, 9.3) * 2 - 1,
        hh = hash(i, 4.1);
      const x = plane.x + hx * 260,
        z = plane.z + hz * 260;
      const fall = (time * (30 + hh * 16) + hh * 500) % 130;
      const y = plane.y + 70 - fall;
      const rx = ctx.R[0] * 0.4,
        rz = ctx.R[2] * 0.4;
      const len = 6 + hh * 4;
      const sx = ctx.wind[0] * 0.5,
        sz = ctx.wind[1] * 0.5;
      o = ctx.pushV(d, o, x - rx, y, z - rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x + rx, y, z + rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x + rx + sx, y + len, z + rz + sz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x - rx, y, z - rz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x + rx + sx, y + len, z + rz + sz, 0.75, 0.82, 0.9, 0.35);
      o = ctx.pushV(d, o, x - rx + sx, y + len, z - rz + sz, 0.75, 0.82, 0.9, 0.35);
    }
  }
  for (const st of world.weather.storms) {
    const dx = plane.x - st.x,
      dz = plane.z - st.z;
    const rr = st.r * 1.4;
    if (dx * dx + dz * dz > rr * rr) continue;
    const n = Math.min(220, budget);
    if (n <= 0) break;
    budget -= n;
    for (let i = 0; i < n; i++) {
      const hx = hash(i, 2.3) * 2 - 1,
        hz = hash(i, 7.1) * 2 - 1,
        hh = hash(i, 5.9);
      const x = plane.x + hx * 300,
        z = plane.z + hz * 300;
      const fall = (time * (44 + hh * 20) + hh * 500) % 150;
      const y = plane.y + 80 - fall;
      const rx = ctx.R[0] * 0.4,
        rz = ctx.R[2] * 0.4;
      const len = 9 + hh * 6;
      const sx = ctx.wind[0] * 0.7,
        sz = ctx.wind[1] * 0.7;
      o = ctx.pushV(d, o, x - rx, y, z - rz, 0.6, 0.66, 0.75, 0.5);
      o = ctx.pushV(d, o, x + rx, y, z + rz, 0.6, 0.66, 0.75, 0.5);
      o = ctx.pushV(d, o, x + rx + sx, y + len, z + rz + sz, 0.6, 0.66, 0.75, 0.5);
      o = ctx.pushV(d, o, x - rx, y, z - rz, 0.6, 0.66, 0.75, 0.5);
      o = ctx.pushV(d, o, x + rx + sx, y + len, z + rz + sz, 0.6, 0.66, 0.75, 0.5);
      o = ctx.pushV(d, o, x - rx + sx, y + len, z - rz + sz, 0.6, 0.66, 0.75, 0.5);
    }
  }
  return o;
}
