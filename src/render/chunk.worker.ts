// Chunk worker entry: bundled to gen/ as an iife and booted from a blob URL
// (Bun cannot bundle URL-referenced workers). Receives the terrain replica on
// 'state' (always before any bake job on the same port), replays the weather
// lockstep stream on 'mirror' into its own Weather replica, and answers
// 'bake' jobs with byte-identical results to a main-thread bakeChunk +
// bakeTrees: heights come from the same imul-integer noise and shadowAt is
// the same lattice sampling of shadowFactorWeather / 255.
import { TerrainFieldFbm } from '../core/terrain.ts';
import { Weather } from '../core/weather.ts';
import type { FromWorkerMsg, ToWorkerMsg } from './chunkjobs.ts';
import { bakeShadowSamples, makeShadowSampler } from './chunkjobs.ts';
import { bakeChunk, CHUNK_CELL } from './chunks.ts';
import { shadowFactorWeather } from './mesh/common.ts';
import { bakeTrees } from './mesh/terrain.ts';

let terrain: TerrainFieldFbm | null = null;
let weather: Weather | null = null;
let mirrorMismatch = false;

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as ToWorkerMsg;
  let output: FromWorkerMsg | undefined;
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
  } else if (msg.t === 'mirror') {
    if (weather) {
      // Workers never render rain, so Weather.planeY (drop spawn height)
      // stays at 0 here; it is render-only and excluded from the hash.
      weather.update(msg.dt, { planeX: msg.x, planeZ: msg.z });
      if (!mirrorMismatch) {
        const mine = weather.hashState();
        if (mine !== msg.h) {
          mirrorMismatch = true;
          output = { t: 'hashfail', theirs: msg.h, mine };
        }
      }
    }
  } else if (terrain && weather && msg.t === 'bake') {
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
    output = { t: 'baked', gen: msg.gen, cx: msg.cx, cz: msg.cz, baked, trees };
  }
  if (output) {
    const transfer: Transferable[] = [];
    if (output.t === 'baked') {
      for (const l of output.baked.lods) transfer.push(l.verts.buffer, l.idx.buffer);
      transfer.push(output.trees.verts.buffer);
    }
    (self as unknown as Worker).postMessage(output, transfer);
  }
};
