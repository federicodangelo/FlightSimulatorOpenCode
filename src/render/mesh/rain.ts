import type { Plane } from '../../core/plane.ts';
import type { RainDrop } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import type { MeshCtx } from './common.ts';

function pushDrops(
  ctx: MeshCtx,
  d: Float32Array,
  o: number,
  drops: RainDrop[],
  plane: Plane,
  wx: number,
  wz: number,
  cullR: number,
  yLo: number,
  yHi: number,
  lenK: number,
  r: number,
  g: number,
  b: number,
  a: number,
): number {
  const rx = ctx.R[0] * 0.4,
    rz = ctx.R[2] * 0.4;
  for (const dr of drops) {
    if (dr.spd === 0) continue;
    if (o + 42 > d.length) return o;
    const px = dr.x - plane.x,
      pz = dr.z - plane.z;
    if (px * px + pz * pz > cullR * cullR) continue;
    if (dr.y < plane.y + yLo || dr.y > plane.y + yHi) continue;
    const len = dr.spd * lenK;
    const k = len / dr.spd;
    const tx = dr.x - wx * k,
      ty = dr.y + len,
      tz = dr.z - wz * k;
    o = ctx.pushV(d, o, dr.x - rx, dr.y, dr.z - rz, r, g, b, a);
    o = ctx.pushV(d, o, dr.x + rx, dr.y, dr.z + rz, r, g, b, a);
    o = ctx.pushV(d, o, tx + rx, ty, tz + rz, r, g, b, a);
    o = ctx.pushV(d, o, dr.x - rx, dr.y, dr.z - rz, r, g, b, a);
    o = ctx.pushV(d, o, tx + rx, ty, tz + rz, r, g, b, a);
    o = ctx.pushV(d, o, tx - rx, ty, tz - rz, r, g, b, a);
  }
  return o;
}

export function buildRain(
  ctx: MeshCtx,
  world: World,
  plane: Plane,
  d: Float32Array,
  o: number,
): number {
  const [wx, wz] = ctx.wind;
  for (const zn of world.zones) {
    const dx = plane.x - zn.x,
      dz = plane.z - zn.z;
    const near = zn.r + 500;
    if (dx * dx + dz * dz > near * near) continue;
    o = pushDrops(
      ctx,
      d,
      o,
      zn.drops,
      plane,
      wx,
      wz,
      near + 60,
      -600,
      160,
      0.12,
      0.75,
      0.82,
      0.9,
      0.35,
    );
  }
  for (const st of world.weather.storms) {
    const dx = plane.x - st.x,
      dz = plane.z - st.z;
    const near = st.r * 1.4 + 500;
    if (dx * dx + dz * dz > near * near) continue;
    o = pushDrops(
      ctx,
      d,
      o,
      st.drops,
      plane,
      wx,
      wz,
      near + 60,
      -600,
      160,
      0.14,
      0.6,
      0.66,
      0.75,
      0.5,
    );
  }
  return o;
}
