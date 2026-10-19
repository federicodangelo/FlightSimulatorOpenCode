// Chunk worker entry: bundled to gen/ as an iife and booted from a blob URL
// (Bun cannot bundle URL-referenced workers). Receives the terrain replica on
// 'state' (always before any bake job on the same port) and answers 'bake'
// jobs with byte-identical results to a main-thread bakeChunk + bakeTrees,
// because heights come from the same imul-integer noise and shadowAt is the
// inverse lookup of the pre-sampled grid.
import { TerrainFieldFbm } from '../core/terrain.ts';
import type { ChunkJob, ChunkResult, StateMsg } from './chunkjobs.ts';
import { makeShadowSampler } from './chunkjobs.ts';
import { bakeChunk, CHUNK_CELL } from './chunks.ts';
import { bakeTrees } from './mesh/terrain.ts';

let terrain: TerrainFieldFbm | null = null;

self.onmessage = (e: MessageEvent) => {
  const msg = e.data as StateMsg | ChunkJob;
  if (msg.t === 'state') {
    terrain = TerrainFieldFbm.fromState(msg.state);
    return;
  }
  if (msg.t !== 'bake' || !terrain) return;
  const t = terrain;
  const x0 = msg.cx * CHUNK_CELL;
  const z0 = msg.cz * CHUNK_CELL;
  const baked = bakeChunk(
    x0,
    z0,
    (x: number, z: number) => t.height(x, z),
    makeShadowSampler(x0, z0, msg.shadows),
  );
  const trees = bakeTrees(x0, z0, t);
  const result: ChunkResult = { t: 'baked', gen: msg.gen, cx: msg.cx, cz: msg.cz, baked, trees };
  const transfer: Transferable[] = [];
  for (const l of baked.lods) transfer.push(l.verts.buffer, l.idx.buffer);
  transfer.push(trees.verts.buffer);
  (self as unknown as Worker).postMessage(result, transfer);
};
