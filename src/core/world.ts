import { nearAirport } from './airport.ts';
import type { Plane } from './plane.ts';
import { crossesRing, RING_PTS } from './rings.ts';
import { RingSpawner } from './spawn.ts';
import type { TerrainField } from './terrain.ts';
import type { Cloud, Flock, FogBank, RainZone, Ring, WeatherCell } from './types.ts';
import { Weather } from './weather.ts';

export class World {
  weather: Weather;
  spawner: RingSpawner;
  rings: Ring[] = [];

  constructor(plane: Plane, terrain: TerrainField, rand: () => number = Math.random) {
    const height = (x: number, z: number): number => terrain.height(x, z);
    this.weather = new Weather(height, rand);
    this.weather.seed(plane.x, plane.z);
    this.spawner = new RingSpawner(height, (x, z) => nearAirport(terrain.airports, x, z, 700));
    for (let i = 0; i < 10; i++) {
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

  get clouds(): Cloud[] {
    return this.weather.clouds;
  }
  get shadowCircles(): Float32Array {
    return this.weather.shadowCircles;
  }
  get shadowCells(): Map<number, number[]> {
    return this.weather.shadowCells;
  }
  get flocks(): Flock[] {
    return this.weather.flocks;
  }
  get zones(): RainZone[] {
    return this.weather.zones;
  }
  get fogs(): FogBank[] {
    return this.weather.fogs;
  }

  get cells(): ReadonlyMap<number, WeatherCell> {
    return this.weather.cells;
  }
  get t(): number {
    return this.weather.t;
  }

  update(dt: number, plane: Plane): number {
    this.weather.update(dt, plane);
    let pts = 0;
    const qx = plane.x - plane.vx * dt,
      qy = plane.y - plane.vy * dt,
      qz = plane.z - plane.vz * dt;
    for (const r of this.rings) {
      if (r.flash > 0) r.flash -= dt;
      if (r.amp > 0) r.y = r.baseY + Math.sin(this.weather.t * r.spd + r.ph) * r.amp;
      if (r.flash <= 0 && crossesRing(qx, qy, qz, plane.x, plane.y, plane.z, r)) {
        pts += RING_PTS[r.kind];
        r.flash = 1.5;
        this.spawner.spawn(r, plane);
      }
    }
    return pts;
  }
}
