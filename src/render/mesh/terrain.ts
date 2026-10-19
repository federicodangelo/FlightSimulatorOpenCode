import { nearAirport } from '../../core/airport.ts';
import { hash } from '../../core/noise.ts';
import type { Plane } from '../../core/plane.ts';
import type { TerrainField } from '../../core/terrain.ts';
import type { Vec3 } from '../../core/types.ts';
import { type MeshCtx, TS, VIEW } from './common.ts';

export function buildTrees(
  ctx: MeshCtx,
  plane: Plane,
  cam: Vec3,
  terrain: TerrainField,
  d: Float32Array,
  o: number,
) {
  const ts = terrain.treeSeed();
  const ix0 = Math.floor((plane.x - VIEW) / TS),
    ix1 = Math.ceil((plane.x + VIEW) / TS);
  const iz0 = Math.floor((plane.z - VIEW) / TS),
    iz1 = Math.ceil((plane.z + VIEW) / TS);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      if (hash(ix * 3 + 11, iz * 7 + 5, ts) > 0.14) continue;
      const x = (ix + hash(ix + 17, iz + 3, ts)) * TS;
      const z = (iz + hash(ix + 29, iz + 23, ts)) * TS;
      if (nearAirport(terrain.airports, x, z, 40)) continue;
      const th = terrain.height(x, z);
      if (th < 10 || th > 430) continue;
      const dist = Math.hypot(x - cam[0], z - cam[2]);
      if (dist > 2600) continue;
      const h = 16 + hash(ix + 41, iz + 13) * 18;
      const hw = h * 0.28;
      const g = (0.55 + hash(ix + 61, iz + 37) * 0.35) / 255;
      const rx = ctx.R[0] * hw,
        ry = ctx.R[1] * hw,
        rz = ctx.R[2] * hw;
      o = ctx.pushV(d, o, x, th + h, z, 40 * g, 96 * g, 46 * g, 1);
      o = ctx.pushV(d, o, x + rx, th + ry, z + rz, 40 * g, 96 * g, 46 * g, 1);
      o = ctx.pushV(d, o, x - rx, th - ry, z - rz, 40 * g, 96 * g, 46 * g, 1);
    }
  }
  return o;
}
