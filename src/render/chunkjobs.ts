// Pure (no WebGL/DOM): job protocol + scheduler that offloads far chunk bakes
// to worker ports. TerrainChunks splits missing cells (near ones bake on main)
// and enqueues the far ones; results arrive through handle() and are checked
// against the current gen and the pending set, so stale-world or evicted
// results never reach the GL upload path.
import type { TerrainState } from '../core/terrain.ts';
import type { BakedChunk } from './chunks.ts';
import { CHUNK_CELLS, TS } from './mesh/common.ts';
import type { BakedTrees } from './mesh/terrain.ts';

export interface StateMsg {
  t: 'state';
  state: TerrainState;
}

export interface ChunkJob {
  t: 'bake';
  gen: number;
  cx: number;
  cz: number;
  // Float64: shadowAt returns doubles and multiplies vertex colors, so a
  // float32 grid would break byte-identical parity with a main-thread bake.
  shadows: Float64Array;
}

export interface ChunkResult {
  t: 'baked';
  gen: number;
  cx: number;
  cz: number;
  baked: BakedChunk;
  trees: BakedTrees;
}

export interface WorkerPort {
  postMessage(msg: StateMsg | ChunkJob, transfer?: Transferable[]): void;
}

// Worker-side glue kept in workerpool.ts (DOM-bound): the scheduler only ever
// touches ports + results, so a port array alone is a valid unbounded pool.
export interface ChunkPool {
  ports: WorkerPort[];
  onMessage(cb: (msg: ChunkResult, port: number) => void): void;
  terminate(): void;
}

// bakeChunk calls shadowAt only at vertex grid points, and every coarser LOD
// grid is an exact sublattice of the finest one (step = TS << lod, s = 17), so
// pre-sampling the 17*17 fine grid covers all LODs with 289 floats per chunk.
export const SHADOW_SIDE = CHUNK_CELLS + 1;
export const SHADOW_SAMPLES = SHADOW_SIDE * SHADOW_SIDE;

export function bakeShadowSamples(
  x0: number,
  z0: number,
  shadowAt: (x: number, z: number) => number,
): Float64Array {
  const out = new Float64Array(SHADOW_SAMPLES);
  let o = 0;
  for (let a = 0; a < SHADOW_SIDE; a++) {
    const x = x0 + a * TS;
    for (let b = 0; b < SHADOW_SIDE; b++) out[o++] = shadowAt(x, z0 + b * TS);
  }
  return out;
}

// Inverse of bakeShadowSamples for the worker's shadowAt: bakeChunk samples
// land exactly on the TS lattice (x0 and a*step are exact in fp arithmetic).
export function makeShadowSampler(
  x0: number,
  z0: number,
  shadows: Float64Array,
): (x: number, z: number) => number {
  return (x: number, z: number): number => {
    const a = Math.round((x - x0) / TS);
    const b = Math.round((z - z0) / TS);
    return shadows[a * SHADOW_SIDE + b];
  };
}

export class ChunkScheduler {
  private ports: WorkerPort[];
  private cap: number;
  private shadowAt: (x: number, z: number) => number;
  private onBaked: (cx: number, cz: number, baked: BakedChunk, trees: BakedTrees) => void;
  private gen = 0;
  private queue: { cx: number; cz: number }[] = [];
  private pending = new Map<number, number>();
  private inflight: number[];

  constructor(
    ports: WorkerPort[],
    capPerPort: number,
    shadowAt: (x: number, z: number) => number,
    onBaked: (cx: number, cz: number, baked: BakedChunk, trees: BakedTrees) => void,
  ) {
    this.ports = ports;
    this.cap = capPerPort;
    this.shadowAt = shadowAt;
    this.onBaked = onBaked;
    this.inflight = new Array<number>(ports.length).fill(0);
  }

  // Same packing as ChunkStore.key.
  public static key(cx: number, cz: number): number {
    return (cx + 512) * 1024 + (cz + 512);
  }

  public get queued(): number {
    return this.queue.length;
  }

  public get inFlight(): number {
    let n = 0;
    for (const v of this.inflight) n += v;
    return n;
  }

  public setState(state: TerrainState): void {
    this.gen = state.gen;
    this.queue.length = 0;
    this.pending.clear();
    this.inflight.fill(0);
    for (const p of this.ports) p.postMessage({ t: 'state', state });
  }

  // Missing cells arrive near->far from ChunkStore.sync; FIFO keeps that order.
  public enqueue(missing: Iterable<{ cx: number; cz: number }>): void {
    for (const s of missing) {
      const k = ChunkScheduler.key(s.cx, s.cz);
      if (this.pending.has(k)) continue;
      this.pending.set(k, this.gen);
      this.queue.push({ cx: s.cx, cz: s.cz });
    }
    this.pump();
  }

  // Evicted cell: its queued or in-flight result must be discarded on arrival.
  public drop(cx: number, cz: number): void {
    this.pending.delete(ChunkScheduler.key(cx, cz));
  }

  public handle(msg: ChunkResult, port = 0): void {
    if (msg.t !== 'baked') return;
    this.inflight[port] = Math.max(0, this.inflight[port] - 1);
    const k = ChunkScheduler.key(msg.cx, msg.cz);
    const pg = this.pending.get(k);
    if (pg === undefined) return;
    this.pending.delete(k);
    if (msg.gen !== this.gen) return;
    this.onBaked(msg.cx, msg.cz, msg.baked, msg.trees);
    this.pump();
  }

  private pump(): void {
    while (this.queue.length > 0) {
      let best = -1;
      for (let i = 0; i < this.ports.length; i++) {
        if (this.inflight[i] < this.cap && (best < 0 || this.inflight[i] < this.inflight[best]))
          best = i;
      }
      if (best < 0) return;
      const j = this.queue.shift() as { cx: number; cz: number };
      const k = ChunkScheduler.key(j.cx, j.cz);
      if (this.pending.get(k) !== this.gen) continue;
      this.inflight[best]++;
      const cell = TS * CHUNK_CELLS;
      const shadows = bakeShadowSamples(j.cx * cell, j.cz * cell, this.shadowAt);
      this.ports[best].postMessage({ t: 'bake', gen: this.gen, cx: j.cx, cz: j.cz, shadows }, [
        shadows.buffer,
      ]);
    }
  }
}
