// Chunk worker entry: bundled to gen/ as an iife and booted from a blob URL
// (Bun cannot bundle URL-referenced workers). Receives the terrain replica on
// 'state' (always before any bake job on the same port), replays the weather
// lockstep stream on 'weatherMirror' into its own Weather replica, and answers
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

function run(msg: ToWorkerMsg): FromWorkerMsg | undefined {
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
  } else if (msg.t === 'weatherMirror') {
    if (weather) {
      weather.update(msg.dt, { planeX: msg.x, planeY: msg.y, planeZ: msg.z });
      if (!mirrorMismatch) {
        const mine = weather.hashState();
        if (mine !== msg.h) {
          mirrorMismatch = true;
          return { t: 'hashfail', theirs: msg.h, mine };
        }
      }
    }
  } else if (msg.t === 'bake') {
    // A bake that arrives before 'state' still has to be answered: silence
    // leaves the scheduler's in-flight slot occupied forever and starves every
    // chunk behind it. Reporting the failure frees the slot and lets the
    // main-thread fallback bake the cell.
    if (!terrain || !weather) {
      return {
        t: 'jobfail',
        gen: msg.gen,
        cx: msg.cx,
        cz: msg.cz,
        error: 'bake requested before terrain state was sent',
      };
    }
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
    return { t: 'baked', gen: msg.gen, cx: msg.cx, cz: msg.cz, baked, trees };
  }
  return undefined;
}

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as ToWorkerMsg;
  let output: FromWorkerMsg | undefined;
  try {
    output = run(msg);
  } catch (err) {
    // Reporting the failure is the only way the main side learns the job is
    // over: a silent throw would leave the scheduler slot busy forever and
    // starve every chunk behind it.
    if (msg && msg.t === 'bake') {
      output = { t: 'jobfail', gen: msg.gen, cx: msg.cx, cz: msg.cz, error: String(err) };
    } else {
      // A throw outside a bake means the replica itself is unusable, so the
      // port is retired rather than trusted with the next job.
      output = { t: 'workererror', error: String(err) };
    }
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
