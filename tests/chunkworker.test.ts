import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import { Weather } from '../src/core/weather.ts';
import type { ChunkResult, FromWorkerMsg, HashFailMsg } from '../src/render/chunkjobs.ts';
import { bakeChunk, CHUNK_CELL } from '../src/render/chunks.ts';
import { shadowFactorWeather } from '../src/render/mesh/common.ts';
import { bakeTrees } from '../src/render/mesh/terrain.ts';
import { lcg } from './renderhelpers.ts';

const workerPath = fileURLToPath(new URL('../src/render/chunk.worker.ts', import.meta.url));

describe('chunk worker parity', () => {
  test('worker lockstep replica bakes byte-identical to main-thread weather', async () => {
    const field = new TerrainFieldFbm(lcg(4242));
    const mainW = new Weather((x: number, z: number) => field.height(x, z), lcg(99));
    mainW.seed(0, 0);
    // Snapshot exactly like a World constructor would, before any update().
    const mirror = mainW.mirrorState();
    const seedX = mainW.seedX;
    const seedZ = mainW.seedZ;

    // Scripted flight-like walk: 240 frames of wind wander + cell churn.
    const frames: { dt: number; x: number; y: number; z: number; h: number }[] = [];
    for (let i = 0; i < 240; i++) {
      const dt = 1 / 60;
      const x = 900 * Math.cos(i * 0.02);
      const y = 300 + 40 * Math.sin(i * 0.05);
      const z = 700 * Math.sin(i * 0.02);
      mainW.update(dt, { planeX: x, planeY: y, planeZ: z });
      frames.push({ dt, x, y, z, h: mainW.hashState() });
    }

    const cells: [number, number][] = [];
    for (let cx = 0; cells.length < 2 && cx < 4; cx++) {
      for (let cz = 0; cells.length < 2 && cz < 4; cz++) {
        if (bakeTrees(cx * CHUNK_CELL, cz * CHUNK_CELL, field).nTrees > 0) {
          cells.push([cx, cz]);
        }
      }
    }
    expect(cells.length).toBe(2);

    const worker = new Worker(workerPath);
    const hashFails: HashFailMsg[] = [];
    const bakedQ: ChunkResult[] = [];
    let wake: (() => void) | undefined;
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data as FromWorkerMsg;
      if (m.t === 'hashfail') hashFails.push(m);
      else {
        bakedQ.push(m);
        wake?.();
      }
    };
    const nextBaked = (): Promise<ChunkResult> =>
      new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('worker timeout')), 10000);
        wake = () => {
          clearTimeout(timer);
          wake = undefined;
          res(bakedQ.shift() as ChunkResult);
        };
      });

    worker.postMessage({ t: 'state', state: field.bakeState(), weather: mirror, seedX, seedZ });
    for (const f of frames) worker.postMessage({ t: 'weatherMirror', ...f });

    for (const [cx, cz] of cells) {
      const x0 = cx * CHUNK_CELL;
      const z0 = cz * CHUNK_CELL;
      worker.postMessage({ t: 'bake', gen: field.gen, cx, cz });
      const res = await nextBaked();
      const want = bakeChunk(
        x0,
        z0,
        (x: number, z: number) => field.height(x, z),
        (x: number, z: number) => shadowFactorWeather(mainW, x, z) / 255,
      );
      const wantTrees = bakeTrees(x0, z0, field);
      expect(res.t).toBe('baked');
      expect(res.gen).toBe(field.gen);
      expect(res.baked.lods.length).toBe(want.lods.length);
      for (let i = 0; i < want.lods.length; i++) {
        expect(Array.from(res.baked.lods[i].verts)).toEqual(Array.from(want.lods[i].verts));
        expect(Array.from(res.baked.lods[i].idx)).toEqual(Array.from(want.lods[i].idx));
        expect(res.baked.lods[i].nVerts).toBe(want.lods[i].nVerts);
        expect(res.baked.lods[i].nTris).toBe(want.lods[i].nTris);
      }
      expect(res.baked.minH).toBe(want.minH);
      expect(res.baked.maxH).toBe(want.maxH);
      expect(res.trees.nTrees).toBe(wantTrees.nTrees);
      expect(res.trees.nTrees).toBeGreaterThan(0);
      expect(Array.from(res.trees.verts)).toEqual(Array.from(wantTrees.verts));
    }
    expect(hashFails).toEqual([]);
    worker.terminate();
  });

  test('a bake posted before any state is answered, not left in flight', async () => {
    // Silence here would keep the scheduler's in-flight slot busy forever and
    // starve every chunk queued behind it.
    const worker = new Worker(workerPath);
    const reply: Promise<FromWorkerMsg> = new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('worker stayed silent')), 10000);
      worker.onmessage = (e: MessageEvent) => {
        clearTimeout(timer);
        res(e.data as FromWorkerMsg);
      };
    });
    worker.postMessage({ t: 'bake', gen: 0, cx: 1, cz: 2 });
    const m = await reply;
    expect(m.t).toBe('jobfail');
    if (m.t === 'jobfail') {
      expect(m.cx).toBe(1);
      expect(m.cz).toBe(2);
      expect(m.error).toContain('state');
    }
    worker.terminate();
  });
});
