import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { TerrainFieldFbm } from '../src/core/terrain.ts';
import type { ChunkResult } from '../src/render/chunkjobs.ts';
import { bakeShadowSamples } from '../src/render/chunkjobs.ts';
import { bakeChunk, CHUNK_CELL } from '../src/render/chunks.ts';
import { bakeTrees } from '../src/render/mesh/terrain.ts';
import { lcg } from './renderhelpers.ts';

const workerPath = fileURLToPath(new URL('../src/render/chunk.worker.ts', import.meta.url));

function ask(worker: Worker, msg: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('worker timeout')), 10000);
    worker.onmessage = (e: MessageEvent) => {
      clearTimeout(timer);
      resolve(e.data);
    };
    worker.postMessage(msg);
  });
}

describe('chunk worker parity', () => {
  test('worker bakes are byte-identical to main-thread bakeChunk + bakeTrees', async () => {
    const field = new TerrainFieldFbm(lcg(4242));
    const shadowAt = (x: number, z: number): number =>
      0.6 + 0.2 * Math.sin(x * 0.0007) + 0.1 * Math.cos(z * 0.0011);
    const main = (x0: number, z0: number) =>
      bakeChunk(x0, z0, (x: number, z: number) => field.height(x, z), shadowAt);

    // Deterministic cell scan: keep parity cells that actually have trees so
    // the tree payload path is exercised.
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
    worker.postMessage({ t: 'state', state: field.bakeState() });
    for (const [cx, cz] of cells) {
      const x0 = cx * CHUNK_CELL;
      const z0 = cz * CHUNK_CELL;
      const shadows = bakeShadowSamples(x0, z0, shadowAt);
      const res = (await ask(worker, {
        t: 'bake',
        gen: field.gen,
        cx,
        cz,
        shadows,
      })) as ChunkResult;
      const want = main(x0, z0);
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
    worker.terminate();
  });
});
