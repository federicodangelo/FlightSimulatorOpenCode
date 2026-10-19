import { nearAirport } from './airport.ts';
import { Flocks } from './flocks.ts';
import type { Plane } from './plane.ts';
import { crossesRing, RING_PTS } from './rings.ts';
import { RingSpawner } from './spawn.ts';
import type { TerrainField } from './terrain.ts';
import type { Ring, WeatherCell } from './types.ts';
import { Weather } from './weather.ts';

const RING_COUNT = 10;
const RING_FLASH_S = 1.5;
const AIRPORT_AVOID_M = 700;

export class World {
  public weather: Weather;
  public flocks: Flocks;
  public spawner: RingSpawner;
  public rings: Ring[] = [];
  public ringsEnabled: boolean;

  constructor(
    plane: Plane,
    terrain: TerrainField,
    rand: () => number = Math.random,
    ringsEnabled = true,
  ) {
    const height = (x: number, z: number): number => terrain.height(x, z);
    this.weather = new Weather(height, rand);
    this.flocks = new Flocks(height, rand, plane.x, plane.z);
    this.weather.seed(plane.x, plane.z);
    this.spawner = new RingSpawner(height, (x, z) =>
      nearAirport(terrain.airports, x, z, AIRPORT_AVOID_M),
    );
    this.ringsEnabled = ringsEnabled;
    if (!this.ringsEnabled) return;
    for (let i = 0; i < RING_COUNT; i++) {
      const r: Ring = {
        x: 0,
        y: 0,
        z: 0,
        nx: 0,
        nz: 0,
        r: 0,
        flash: 0,
        kind: 0,
        baseY: 0,
        amp: 0,
        spd: 0,
        ph: 0,
      };
      this.spawner.spawn(r, plane);
      this.rings.push(r);
    }
  }

  public get cells(): ReadonlyMap<number, WeatherCell> {
    return this.weather.cells;
  }
  public get t(): number {
    return this.weather.t;
  }

  public update(dt: number, plane: Plane): number {
    this.weather.planeY = plane.y;
    this.weather.update(dt, { planeX: plane.x, planeZ: plane.z });
    this.flocks.update(dt, plane);
    if (!this.ringsEnabled) return 0;
    let pts = 0;
    const qx = plane.x - plane.vx * dt,
      qy = plane.y - plane.vy * dt,
      qz = plane.z - plane.vz * dt;
    for (const r of this.rings) {
      if (r.flash > 0) r.flash -= dt;
      if (r.amp > 0) r.y = r.baseY + Math.sin(this.weather.t * r.spd + r.ph) * r.amp;
      if (r.flash <= 0 && crossesRing(qx, qy, qz, plane.x, plane.y, plane.z, r)) {
        pts += RING_PTS[r.kind];
        r.flash = RING_FLASH_S;
        this.spawner.spawn(r, plane);
      }
    }
    return pts;
  }
}
