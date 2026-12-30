// Pure (no WebGL/DOM): job protocol + scheduler that offloads far chunk bakes
// to worker ports. TerrainChunks splits missing cells (near ones bake on main)
// and enqueues the far ones; results arrive through handle() and are checked
// against the current gen and the pending set, so stale-world or evicted
// results never reach the GL upload path.
import { coordKey } from '../core/key.ts';
import type { TerrainState } from '../core/terrain.ts';
import type { WeatherMirror } from '../core/weather.ts';
import type { BakedChunk, ChunkCoord } from './chunks.ts';
import { CHUNK_CELLS, TS } from './mesh/common.ts';
import type { BakedTrees } from './mesh/terrain.ts';

// Weather lockstep: main broadcasts the constructor-derived mirror state plus
// the World-constructor seed coords, then replays every weather.update() call
// as a weatherMirror message. The worker replays them into its own Weather
// replica and compares hashState() to h, latching a hashfail until the next
// 'state'.
export interface StateMsg {
  t: 'state';
  state: TerrainState;
  weather: WeatherMirror;
  seedX: number;
  seedZ: number;
}

export interface WeatherMirrorMsg {
  t: 'weatherMirror';
  dt: number;
  x: number;
  y: number;
  z: number;
  h: number;
}

export interface ChunkJob {
  t: 'bake';
  gen: number;
  cx: number;
  cz: number;
}

export interface ChunkResult {
  t: 'baked';
  gen: number;
  cx: number;
  cz: number;
  baked: BakedChunk;
  trees: BakedTrees;
}

export interface HashFailMsg {
  t: 'hashfail';
  theirs: number;
  mine: number;
}

// Emitted by the worker when a bake throws, so the main side can free the
// port slot instead of waiting for a result that will never arrive.
export interface JobFailMsg {
  t: 'jobfail';
  gen: number;
  cx: number;
  cz: number;
  error: string;
}

// A throw outside a bake (bad 'state' or weather replay) leaves the worker's
// terrain/weather replica broken, so the port cannot be trusted with any
// further job and the scheduler retires it.
export interface WorkerErrorMsg {
  t: 'workererror';
  error: string;
}

export type ToWorkerMsg = StateMsg | WeatherMirrorMsg | ChunkJob;
export type FromWorkerMsg = ChunkResult | HashFailMsg | JobFailMsg | WorkerErrorMsg;

export interface WorkerPort {
  postMessage(msg: ToWorkerMsg, transfer?: Transferable[]): void;
}

// Worker-side glue kept in workerpool.ts (DOM-bound): the scheduler only ever
// touches ports + results, so a port array alone is a valid unbounded pool.
// onError fires when a worker dies outright (crash, killed, blocked blob) and
// can never answer again for the jobs already posted to it.
export interface ChunkPool {
  ports: WorkerPort[];
  onMessage(cb: (msg: FromWorkerMsg, port: number) => void): void;
  onError(cb: (port: number) => void): void;
  terminate(): void;
}

// Attempts a chunk gets from the pool before the scheduler quarantines it; a
// deterministic throw would otherwise be retried on every sync forever.
export const MAX_JOB_RETRY = 2;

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
  private onBaked: (cx: number, cz: number, baked: BakedChunk, trees: BakedTrees) => void;
  private onHashFail?: ((port: number, theirs: number, mine: number) => void) | undefined;
  private onPoolDead?: (() => void) | undefined;
  private gen = 0;
  private queue: ChunkCoord[] = [];
  private pending = new Map<number, number>();
  private inflight: number[];
  // Jobs currently posted per port, so a dead port's work can be handed back
  // to a live one instead of being stranded in the inflight accounting.
  private portJobs: ChunkCoord[][];
  private retired: boolean[];
  private poolDead = false;
  // Chunks whose bakes threw, counted per key (see MAX_JOB_RETRY).
  private failed = new Map<number, number>();

  constructor(
    ports: WorkerPort[],
    capPerPort: number,
    onBaked: (cx: number, cz: number, baked: BakedChunk, trees: BakedTrees) => void,
    onHashFail?: (port: number, theirs: number, mine: number) => void,
    onPoolDead?: () => void,
  ) {
    this.ports = ports;
    this.cap = capPerPort;
    this.onBaked = onBaked;
    this.onHashFail = onHashFail;
    this.onPoolDead = onPoolDead;
    this.inflight = new Array<number>(ports.length).fill(0);
    this.portJobs = ports.map(() => []);
    this.retired = new Array<boolean>(ports.length).fill(false);
  }

  /**
   * Chunk coordinates as a Map key. ChunkStore.key calls the very same core
   * packer, so a job key and the store slot it is meant to fill cannot drift
   * apart, and coordinates far from the origin no longer alias onto a nearer
   * column the way the old 1024-slot packing did.
   */
  public static key(cx: number, cz: number): number {
    return coordKey(cx, cz);
  }

  public get queued(): number {
    return this.queue.length;
  }

  public get inFlight(): number {
    let n = 0;
    for (const v of this.inflight) n += v;
    return n;
  }

  public setState(state: TerrainState, weather: WeatherMirror, seedX: number, seedZ: number): void {
    this.gen = state.gen;
    this.queue.length = 0;
    this.pending.clear();
    this.inflight.fill(0);
    for (const jobs of this.portJobs) jobs.length = 0;
    // A new world means new chunks, so the retry quarantine starts over.
    this.failed.clear();
    for (const p of this.ports) p.postMessage({ t: 'state', state, weather, seedX, seedZ });
  }

  // Broadcast in-order lockstep replay of one weather.update() frame. Sent to
  // every port (not just busy ones) so each replica stays aligned for whenever
  // its next bake job runs.
  public mirrorWeather(dt: number, x: number, y: number, z: number, h: number): void {
    for (const p of this.ports) p.postMessage({ t: 'weatherMirror', dt, x, y, z, h });
  }

  // Missing cells arrive near->far from ChunkStore.sync; FIFO keeps that order.
  public enqueue(missing: ChunkCoord[]): void {
    for (const s of missing) {
      const k = ChunkScheduler.key(s.cx, s.cz);
      if (this.pending.has(k)) continue;
      if ((this.failed.get(k) ?? 0) >= MAX_JOB_RETRY) continue;
      this.pending.set(k, this.gen);
      this.queue.push({ cx: s.cx, cz: s.cz });
    }
    this.pump();
  }

  // Evicted cell: its queued or in-flight result must be discarded on arrival.
  public drop(cx: number, cz: number): void {
    this.pending.delete(ChunkScheduler.key(cx, cz));
  }

  public handle(msg: FromWorkerMsg, port = 0): void {
    if (msg.t === 'hashfail') {
      this.onHashFail?.(port, msg.theirs, msg.mine);
      return;
    }
    if (msg.t === 'workererror') {
      this.portFailed(port);
      return;
    }
    const key = ChunkScheduler.key(msg.cx, msg.cz);
    if (port >= 0 && port < this.portJobs.length) {
      const jobs = this.portJobs[port];
      let found = false;
      for (let i = 0; i < jobs.length; i++) {
        if (ChunkScheduler.key(jobs[i].cx, jobs[i].cz) === key) {
          jobs[i] = jobs[jobs.length - 1];
          jobs.pop();
          found = true;
          break;
        }
      }
      // Only a job this port was actually given frees a slot. A stray result
      // (a duplicate, or one from a world generation already replaced) must not
      // spend a slot belonging to a job still running, or the port is handed
      // more work than it can answer for.
      if (found) this.inflight[port] = Math.max(0, this.inflight[port] - 1);
    }
    const pg = this.pending.get(key);
    if (msg.t === 'jobfail') {
      // The bake threw: free the slot and let the next sync retry the cell,
      // up to MAX_JOB_RETRY times, so a poison chunk cannot spin the pool.
      if (pg !== undefined) {
        this.pending.delete(key);
        this.failed.set(key, (this.failed.get(key) ?? 0) + 1);
      }
      this.pump();
      return;
    }
    if (pg === undefined) return;
    this.pending.delete(key);
    if (msg.gen !== this.gen) return;
    this.onBaked(msg.cx, msg.cz, msg.baked, msg.trees);
    this.pump();
  }

  // A worker that died (or failed to boot) will never answer for the jobs
  // already posted to it. Retire the port, hand its jobs back to the head of
  // the queue for the surviving ports, and report once the last one is gone so
  // the owner can fall back to main-thread bakes.
  public portFailed(port: number): void {
    if (port < 0 || port >= this.ports.length || this.retired[port]) return;
    this.retired[port] = true;
    const stranded = this.portJobs[port];
    if (stranded.length > 0) this.queue.unshift(...stranded);
    this.portJobs[port] = [];
    this.inflight[port] = 0;
    if (!this.poolDead && this.retired.every(Boolean)) {
      this.poolDead = true;
      this.onPoolDead?.();
    }
    this.pump();
  }

  public get deadPorts(): number {
    let n = 0;
    for (const r of this.retired) if (r) n++;
    return n;
  }

  private pump(): void {
    while (this.queue.length > 0) {
      let best = -1;
      for (let i = 0; i < this.ports.length; i++) {
        if (this.retired[i]) continue;
        if (this.inflight[i] < this.cap && (best < 0 || this.inflight[i] < this.inflight[best]))
          best = i;
      }
      if (best < 0) return;
      const j = this.queue.shift() as ChunkCoord;
      const k = ChunkScheduler.key(j.cx, j.cz);
      if (this.pending.get(k) !== this.gen) continue;
      this.inflight[best]++;
      this.portJobs[best].push(j);
      this.ports[best].postMessage({ t: 'bake', gen: this.gen, cx: j.cx, cz: j.cz });
    }
  }
}
