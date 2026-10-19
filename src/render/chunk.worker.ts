// Chunk worker entry: bundled to gen/ as an iife and booted from a blob URL
// (Bun cannot bundle URL-referenced workers). Receives the terrain replica on
// 'state' (always before any bake job on the same port), replays the weather
// lockstep stream on 'mirror' into its own Weather replica, and answers
// 'bake' jobs with byte-identical results to a main-thread bakeChunk +
// bakeTrees: heights come from the same imul-integer noise and shadowAt is
// the same lattice sampling of shadowFactorWeather / 255.
import type { Plane } from '../core/plane.ts';
import { TerrainFieldFbm } from '../core/terrain.ts';
import { Weather } from '../core/weather.ts';
import type { ChunkJob, HashFailMsg, MirrorMsg, StateMsg } from './chunkjobs.ts';
import { bakeShadowSamples, makeShadowSampler } from './chunkjobs.ts';
import { bakeChunk, CHUNK_CELL } from './chunks.ts';
import { shadowFactorWeather } from './mesh/common.ts';
import { bakeTrees } from './mesh/terrain.ts';

let terrain: TerrainFieldFbm | null = null;
let weather: Weather | null = null;
let mirrorMismatch = false;

function postHashFail(theirs: number, mine: number): void {
  const msg: HashFailMsg = { t: 'hashfail', theirs, mine };
  (self as unknown as Worker).postMessage(msg);
}

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as StateMsg | MirrorMsg | ChunkJob;
  if (msg.t === 'state') {
    terrain = TerrainFieldFbm.fromState(msg.state);
    const t = terrain;
    // rand only feeds puff/drop payloads (excluded from hashState), so any
    // stub stream works; the wind/seed fields are overwritten anyway.
    weather = new Weather(
      (x: number, z: number) => t.height(x, z),
      () => 0.5,
    );
    weather.applyMirrorState(msg.weather);
    weather.seed(msg.seedX, msg.seedZ);
    mirrorMismatch = false;
    return;
  }
  if (msg.t === 'mirror') {
    if (!weather) return;
    // plane.y only feeds rain/storm drop spawn height (never the hash).
    weather.update(msg.dt, { x: msg.x, y: 0, z: msg.z } as Plane);
    if (!mirrorMismatch) {
      const mine = weather.hashState();
      if (mine !== msg.h) {
        mirrorMismatch = true;
        postHashFail(msg.h, mine);
      }
    }
    return;
  }
  if (msg.t !== 'bake' || !terrain || !weather) return;
  const t = terrain;
  const w = weather;
  const x0 = msg.cx * CHUNK_CELL;
  const z0 = msg.cz * CHUNK_CELL;
  const samples = bakeShadowSamples(
    x0,
    z0,
    (x: number, z: number) => shadowFactorWeather(w, x, z) / 255,
  );
  const baked = bakeChunk(
    x0,
    z0,
    (x: number, z: number) => t.height(x, z),
    makeShadowSampler(x0, z0, samples),
  );
  const trees = bakeTrees(x0, z0, t);
  const result = { t: 'baked', gen: msg.gen, cx: msg.cx, cz: msg.cz, baked, trees };
  const transfer: Transferable[] = [];
  for (const l of baked.lods) transfer.push(l.verts.buffer, l.idx.buffer);
  transfer.push(trees.verts.buffer);
  (self as unknown as Worker).postMessage(result, transfer);
};
