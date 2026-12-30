import { coordKey } from '../core/key.ts';
import { norm } from '../core/noise.ts';
import type { TerrainField } from '../core/terrain.ts';
import { terrainColor } from '../core/terrain.ts';
import type { Vec3 } from '../core/types.ts';
import type { World } from '../core/world.ts';
import type { ChunkPool } from './chunkjobs.ts';
import { ChunkScheduler, MAX_JOB_RETRY } from './chunkjobs.ts';
import { aBoxVisible, CHUNK_CELLS, shadowFactor, TS, VIEW } from './mesh/common.ts';
import type { BakedTrees } from './mesh/terrain.ts';
import { bakeTrees } from './mesh/terrain.ts';

export const CHUNK_CELL = TS * CHUNK_CELLS;
const LOD_COUNT = 3;
const LOD_R0 = 1400;
const LOD_R1 = 3080;
// With far cells and shadow rebakes on the worker pool, main-thread bakes
// cover only the near ring, so the budgets can sit at worker-friendly caps.
const BAKE_BUDGET = 1;
const BOOT_BUDGET = 8;
const H_PAD = 600;

export interface BakedLod {
  verts: Float32Array;
  idx: Uint16Array;
  nVerts: number;
  nTris: number;
}

export interface BakedChunk {
  lods: BakedLod[];
  minH: number;
  maxH: number;
}

export interface ChunkCoord {
  cx: number;
  cz: number;
}

// Pure (no WebGL): bakes one chunk's 3 LOD meshes on the shared world lattice.
// Height samples extend one cell beyond the chunk (halo) so border-vertex
// normals use the same central differences as the neighbor chunk; without the
// halo the clamped one-sided differences make lighting/color seams at chunk
// borders. shadowAt is pre-normalized to ~[0.72, 1].
export function bakeChunk(
  x0: number,
  z0: number,
  heightAt: (x: number, z: number) => number,
  shadowAt: (x: number, z: number) => number,
): BakedChunk {
  let minH = Infinity;
  let maxH = -Infinity;
  const lods: BakedLod[] = [];
  for (let lod = 0; lod < LOD_COUNT; lod++) {
    const n = 16 >> lod;
    const step = TS << lod;
    const s = n + 1;
    const e = s + 2;
    const h = new Float32Array(e * e);
    for (let a = 0; a < e; a++) {
      for (let b = 0; b < e; b++) {
        h[a * e + b] = heightAt(x0 + (a - 1) * step, z0 + (b - 1) * step);
      }
    }
    const nv = s * s + 4 * s;
    const verts = new Float32Array(nv * 9);
    const color = new Float32Array(s * s * 3);
    for (let a = 0; a < s; a++) {
      for (let b = 0; b < s; b++) {
        const ea = a + 1;
        const eb = b + 1;
        const x = x0 + a * step;
        const z = z0 + b * step;
        const hv = h[ea * e + eb];
        if (hv < minH) minH = hv;
        if (hv > maxH) maxH = hv;
        const nrm = norm([
          -(h[(ea + 1) * e + eb] - h[(ea - 1) * e + eb]) / step,
          1,
          -(h[ea * e + eb + 1] - h[ea * e + eb - 1]) / step,
        ]);
        const sh = shadowAt(x, z);
        const col = terrainColor(hv, 1, x, z, 1 - nrm[1]);
        const ci = (a * s + b) * 3;
        color[ci] = col[0] * sh;
        color[ci + 1] = col[1] * sh;
        color[ci + 2] = col[2] * sh;
        const vi = (a * s + b) * 9;
        verts[vi] = x;
        verts[vi + 1] = hv;
        verts[vi + 2] = z;
        verts[vi + 3] = color[ci];
        verts[vi + 4] = color[ci + 1];
        verts[vi + 5] = color[ci + 2];
        verts[vi + 6] = nrm[0];
        verts[vi + 7] = nrm[1];
        verts[vi + 8] = nrm[2];
      }
    }
    let o = s * s * 9;
    const push = (
      x: number,
      y: number,
      z: number,
      cr: number,
      cg: number,
      cb: number,
      nx: number,
      ny: number,
      nz: number,
    ): void => {
      verts[o++] = x;
      verts[o++] = y;
      verts[o++] = z;
      verts[o++] = cr;
      verts[o++] = cg;
      verts[o++] = cb;
      verts[o++] = nx;
      verts[o++] = ny;
      verts[o++] = nz;
    };
    for (let edge = 0; edge < 4; edge++) {
      for (let i = 0; i < s; i++) {
        const a = edge === 0 ? 0 : edge === 1 ? n : i;
        const b = edge === 2 ? 0 : edge === 3 ? n : i;
        const ci = (a * s + b) * 3;
        const vi = (a * s + b) * 9;
        push(
          x0 + a * step,
          h[(a + 1) * e + (b + 1)] - step,
          z0 + b * step,
          color[ci],
          color[ci + 1],
          color[ci + 2],
          verts[vi + 6],
          verts[vi + 7],
          verts[vi + 8],
        );
      }
    }
    const idx = new Uint16Array(n * n * 6 + 4 * n * 6);
    let k = 0;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        const v00 = a * s + b;
        const v10 = (a + 1) * s + b;
        const v11 = (a + 1) * s + b + 1;
        const v01 = a * s + b + 1;
        idx[k++] = v00;
        idx[k++] = v10;
        idx[k++] = v11;
        idx[k++] = v00;
        idx[k++] = v11;
        idx[k++] = v01;
      }
    }
    const ring = s * s;
    for (let edge = 0; edge < 4; edge++) {
      for (let i = 0; i < n; i++) {
        const a0 = edge === 0 ? 0 : edge === 1 ? n : i;
        const a1 = edge === 0 ? 0 : edge === 1 ? n : i + 1;
        const b0 = edge === 2 ? 0 : edge === 3 ? n : i;
        const b1 = edge === 2 ? 0 : edge === 3 ? n : i + 1;
        const v0 = a0 * s + b0;
        const v1 = a1 * s + b1;
        const r0 = ring + edge * s + i;
        const r1 = ring + edge * s + i + 1;
        if (edge === 1 || edge === 2) {
          idx[k++] = v0;
          idx[k++] = r1;
          idx[k++] = v1;
          idx[k++] = v0;
          idx[k++] = r0;
          idx[k++] = r1;
        } else {
          idx[k++] = v0;
          idx[k++] = v1;
          idx[k++] = r1;
          idx[k++] = v0;
          idx[k++] = r1;
          idx[k++] = r0;
        }
      }
    }
    lods.push({ verts, idx, nVerts: nv, nTris: k / 3 });
  }
  return { lods, minH, maxH };
}

export type ChunkSlot = ChunkCoord & {
  d2: number;
};

export type ChunkStoreEntry<V> = ChunkCoord & {
  value: V;
};

// Round-robin cursor for the rolling shadow rebake. Walking store.entries() by
// position meant the cursor pointed at a different chunk every time an entry was
// inserted or evicted — which happens on every frame the camera moves — so the
// same chunks got rebaked over and over while others never saw a shadow update.
// Keying the cursor on the store key instead makes it advance monotonically
// through the sorted key space and wrap.
export function nextRebakeEntry<V>(
  entries: Iterable<ChunkStoreEntry<V>>,
  after: number,
): ChunkStoreEntry<V> | null {
  let next: ChunkStoreEntry<V> | null = null;
  let nextKey = 0;
  let first: ChunkStoreEntry<V> | null = null;
  let firstKey = 0;
  for (const e of entries) {
    const k = ChunkStore.key(e.cx, e.cz);
    if (k > after && (next === null || k < nextKey)) {
      next = e;
      nextKey = k;
    }
    if (first === null || k < firstKey) {
      first = e;
      firstKey = k;
    }
  }
  return next ?? first;
}

// Pure (no WebGL) residency core for world-fixed per-chunk caches: signed key
// packing, wanted-cell disk around a camera, eviction and the near->far
// missing queue. Terrain chunks (and their tree payloads) use this; water
// keeps its own lattice but the same key packing.
export class ChunkStore<V> {
  private cell: number;
  private map = new Map<number, ChunkStoreEntry<V>>();

  constructor(cell: number) {
    this.cell = cell;
  }

  /**
   * Store key for a chunk column. The packing lives in core so the scheduler
   * and every store (terrain chunks, and water blocks through this same class)
   * agree on it, and so coordinates out past a few hundred kilometres — the
   * point where the old 1024-slot bias started aliasing columns onto each
   * other — keep their own entries.
   */
  public static key(cx: number, cz: number): number {
    return coordKey(cx, cz);
  }

  public get size(): number {
    return this.map.size;
  }

  public get(cx: number, cz: number): V | undefined {
    return this.map.get(ChunkStore.key(cx, cz))?.value;
  }

  public set(cx: number, cz: number, value: V): void {
    this.map.set(ChunkStore.key(cx, cz), { cx, cz, value });
  }

  public entries(): IterableIterator<ChunkStoreEntry<V>> {
    return this.map.values();
  }

  public clear(): void {
    this.map.clear();
  }

  // Cells wanted within resR of the camera but not resident, sorted near->far;
  // resident cells outside the disk are dropped and passed to onEvict (GL
  // buffer release lives with the value owner).
  public sync(camX: number, camZ: number, resR: number, onEvict: (value: V) => void): ChunkSlot[] {
    const cell = this.cell;
    const span = Math.ceil(resR / cell);
    const ccx = Math.floor(camX / cell);
    const ccz = Math.floor(camZ / cell);
    const want = new Set<number>();
    const missing: ChunkSlot[] = [];
    for (let cx = ccx - span; cx <= ccx + span; cx++) {
      for (let cz = ccz - span; cz <= ccz + span; cz++) {
        const dx = (cx + 0.5) * cell - camX;
        const dz = (cz + 0.5) * cell - camZ;
        const d2 = dx * dx + dz * dz;
        if (d2 > resR * resR) continue;
        const k = ChunkStore.key(cx, cz);
        want.add(k);
        if (!this.map.has(k)) missing.push({ cx, cz, d2 });
      }
    }
    for (const [k, e] of this.map) {
      if (!want.has(k)) {
        onEvict(e.value);
        this.map.delete(k);
      }
    }
    missing.sort((a, b) => a.d2 - b.d2);
    return missing;
  }

  // Drops every resident cell whose whole cell-square fails to overlap the
  // axis-aligned square centered at (camX, camZ) with half-extent `half`.
  // Water wants a square region (its viewDist box), not a disk; values own
  // no native resources here, but onEvict is accepted for symmetry.
  public evictRect(camX: number, camZ: number, half: number, onEvict?: (value: V) => void): void {
    const cell = this.cell;
    const lim = half + cell / 2;
    for (const [k, e] of this.map) {
      if (
        Math.abs((e.cx + 0.5) * cell - camX) > lim ||
        Math.abs((e.cz + 0.5) * cell - camZ) > lim
      ) {
        if (onEvict) onEvict(e.value);
        this.map.delete(k);
      }
    }
  }
}

interface LodMesh {
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  nVerts: number;
  nTris: number;
}

export interface TreeMesh {
  vbo: WebGLBuffer;
  nVerts: number;
}

export interface Chunk {
  cx: number;
  cz: number;
  lods: LodMesh[];
  trees: TreeMesh | null;
  minH: number;
  maxH: number;
}

export interface TerrainDraw {
  chunk: Chunk;
  lod: number;
  d2: number;
}

export class TerrainChunks {
  private gl: WebGLRenderingContext;
  private terrain: TerrainField;
  private store = new ChunkStore<Chunk>(CHUNK_CELL);
  private gen: number;
  private rebakeKey = -1;
  private lodR0 = LOD_R0;
  private lodR1 = LOD_R1;
  private resR = VIEW + CHUNK_CELL;
  private bootBudget = BOOT_BUDGET;
  private bakeBudget = BAKE_BUDGET;
  private useLod = true;
  private scheduler: ChunkScheduler | null = null;
  private stateSent = false;
  public hashFails = 0;
  // Chunks whose main-thread bake threw, counted per key: the pool fallback
  // path must not re-throw the same poison chunk on every frame.
  private mainFailed = new Map<number, number>();

  constructor(gl: WebGLRenderingContext, terrain: TerrainField, pool?: ChunkPool) {
    this.gl = gl;
    this.terrain = terrain;
    this.gen = terrain.gen;
    if (pool) {
      this.scheduler = new ChunkScheduler(
        pool.ports,
        2,
        (cx, cz, baked, trees) => this.store.set(cx, cz, this.upload(cx, cz, baked, trees)),
        (port, theirs, mine) => {
          this.hashFails++;
          console.warn(`weather mirror desync on worker ${port}: ${theirs} !== ${mine}`);
        },
        () => {
          // Every worker is gone: drop the scheduler so update() falls back to
          // main-thread bakes. Far chunks arrive slower, but no hole is
          // permanent and no job stays in flight forever.
          console.warn('chunk worker pool dead, baking terrain on the main thread');
          this.scheduler = null;
          this.stateSent = false;
        },
      );
      pool.onMessage((m, p) => this.scheduler?.handle(m, p));
      pool.onError((p) => {
        console.warn(`chunk worker ${p} died`);
        this.scheduler?.portFailed(p);
      });
    }
  }

  public setViewScale(mult: number): void {
    this.lodR0 = LOD_R0 * mult;
    this.lodR1 = LOD_R1 * mult;
    this.resR = VIEW * mult + CHUNK_CELL;
    this.bootBudget = BOOT_BUDGET * mult;
    this.bakeBudget = BAKE_BUDGET * mult;
  }

  public setLodEnabled(on: boolean): void {
    this.useLod = on;
  }

  public get resident(): number {
    return this.store.size;
  }
  public get jobsQueued(): number {
    return this.scheduler ? this.scheduler.queued : 0;
  }
  public get jobsInFlight(): number {
    return this.scheduler ? this.scheduler.inFlight : 0;
  }

  private lodOf(d: number): number {
    if (!this.useLod) return 0;
    return d < this.lodR0 ? 0 : d < this.lodR1 ? 1 : 2;
  }

  public clear(): void {
    for (const e of this.store.entries()) this.release(e.value);
    this.store.clear();
    this.rebakeKey = -1;
    this.mainFailed.clear();
  }

  private release(ch: Chunk): void {
    const gl = this.gl;
    for (const l of ch.lods) {
      gl.deleteBuffer(l.vbo);
      gl.deleteBuffer(l.ibo);
    }
    if (ch.trees) gl.deleteBuffer(ch.trees.vbo);
  }

  // Weather lockstep entry from Game's onWeatherFrame hook: fires right after
  // each world.update() (fixed-timestep multi-steps included), so the mirror
  // carries the exact (dt, plane.x, plane.y, plane.z) the weather saw.
  public mirrorWeatherFrame(world: World, dt: number, x: number, y: number, z: number): void {
    if (!this.scheduler) return;
    if (this.terrain.gen !== this.gen) {
      this.clear();
      this.gen = this.terrain.gen;
      this.stateSent = false;
    }
    if (!this.stateSent) this.sendState(world);
    this.scheduler.mirrorWeather(dt, x, y, z, world.weather.hashState());
  }

  // (Re)send the replica state on boot and on every world recreation; the
  // weather seed coords come from the World constructor, not the plane's
  // current position.
  private sendState(world: World): void {
    this.scheduler?.setState(
      this.terrain.bakeState(),
      world.weather.mirrorState(),
      world.weather.seedX,
      world.weather.seedZ,
    );
    this.stateSent = true;
  }

  public update(cam: Vec3, world: World): void {
    if (this.terrain.gen !== this.gen) {
      this.clear();
      this.gen = this.terrain.gen;
      this.stateSent = false;
    }
    if (this.scheduler && !this.stateSent) this.sendState(world);
    const missing = this.store.sync(cam[0], cam[2], this.resR, (ch) => {
      this.release(ch);
      this.scheduler?.drop(ch.cx, ch.cz);
    });
    let budget = this.store.size === 0 ? this.bootBudget : this.bakeBudget;
    if (!this.scheduler) {
      while (missing.length > 0 && budget > 0) {
        const r = missing.shift() as ChunkSlot;
        const raw = this.bakeSafe(r.cx, r.cz, world);
        if (raw) this.store.set(r.cx, r.cz, this.upload(r.cx, r.cz, raw.baked, raw.trees));
        budget--;
      }
      if (this.store.size > 0 && budget > 0) {
        const e = nextRebakeEntry(this.store.entries(), this.rebakeKey);
        if (e) {
          this.rebakeKey = ChunkStore.key(e.cx, e.cz);
          const raw = this.bakeSafe(e.cx, e.cz, world);
          if (raw) {
            this.release(e.value);
            const ch = this.upload(e.cx, e.cz, raw.baked, raw.trees);
            e.value.lods = ch.lods;
            e.value.trees = ch.trees;
            e.value.minH = ch.minH;
            e.value.maxH = ch.maxH;
          }
        }
      }
      return;
    }
    // Cells inside the LOD_R0 radius bake synchronously on main so no hole can
    // starve under the player; everything else queues on the worker pool. The
    // radius has to be the one lodOf() actually uses, or a wide draw distance
    // leaves the far edge of the fine-LOD ring waiting on a worker.
    const inner2 = this.lodR0 * this.lodR0;
    const far: ChunkCoord[] = [];
    for (const s of missing) {
      if (s.d2 <= inner2 && budget > 0) {
        const raw = this.bakeSafe(s.cx, s.cz, world);
        if (raw) this.store.set(s.cx, s.cz, this.upload(s.cx, s.cz, raw.baked, raw.trees));
        budget--;
      } else {
        far.push({ cx: s.cx, cz: s.cz });
      }
    }
    this.scheduler.enqueue(far);
    // Rolling shadow rebake now goes through the pool too; the pending set
    // dedupes, so enqueueing an already-in-flight cell is free.
    if (this.store.size > 0 && missing.length === 0) {
      const e = nextRebakeEntry(this.store.entries(), this.rebakeKey);
      if (e) {
        this.rebakeKey = ChunkStore.key(e.cx, e.cz);
        this.scheduler.enqueue([{ cx: e.cx, cz: e.cz }]);
      }
    }
  }

  public visibleFor(cam: Vec3, pl: Float32Array): TerrainDraw[] {
    const out: TerrainDraw[] = [];
    for (const e of this.store.entries()) {
      const ch = e.value;
      const x0 = ch.cx * CHUNK_CELL;
      const z0 = ch.cz * CHUNK_CELL;
      const dx = x0 + CHUNK_CELL / 2 - cam[0];
      const dz = z0 + CHUNK_CELL / 2 - cam[2];
      const lod = this.lodOf(Math.hypot(dx, dz));
      if (
        !aBoxVisible(pl, x0, ch.minH - H_PAD, z0, x0 + CHUNK_CELL, ch.maxH + H_PAD, z0 + CHUNK_CELL)
      )
        continue;
      out.push({ chunk: ch, lod, d2: dx * dx + dz * dz });
    }
    out.sort((a, b) => a.d2 - b.d2);
    return out;
  }

  // Main-thread bake guarded against a poison chunk: one that throws would
  // otherwise kill update() on every frame, on the pool fallback path as well
  // as inside the inner radius. Retried MAX_JOB_RETRY times, then left missing.
  private bakeSafe(
    cx: number,
    cz: number,
    world: World,
  ): { baked: BakedChunk; trees: BakedTrees } | null {
    const k = ChunkScheduler.key(cx, cz);
    if ((this.mainFailed.get(k) ?? 0) >= MAX_JOB_RETRY) return null;
    try {
      return this.bakeMain(cx, cz, world);
    } catch (err) {
      this.mainFailed.set(k, (this.mainFailed.get(k) ?? 0) + 1);
      console.warn(`chunk bake failed on main (${cx},${cz}): ${String(err)}`);
      return null;
    }
  }

  private bakeMain(cx: number, cz: number, world: World): { baked: BakedChunk; trees: BakedTrees } {
    const x0 = cx * CHUNK_CELL;
    const z0 = cz * CHUNK_CELL;
    const baked = bakeChunk(
      x0,
      z0,
      (x, z) => this.terrain.height(x, z),
      (x, z) => shadowFactor(world, x, z) / 255,
    );
    return { baked, trees: bakeTrees(x0, z0, this.terrain) };
  }

  private upload(cx: number, cz: number, baked: BakedChunk, tb: BakedTrees): Chunk {
    const gl = this.gl;
    const lods: LodMesh[] = [];
    for (const b of baked.lods) {
      const vbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, b.verts, gl.STATIC_DRAW);
      const ibo = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, b.idx, gl.STATIC_DRAW);
      lods.push({ vbo, ibo, nVerts: b.nVerts, nTris: b.nTris });
    }
    let trees: TreeMesh | null = null;
    if (tb.nTrees > 0) {
      const vbo = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, tb.verts, gl.STATIC_DRAW);
      trees = { vbo, nVerts: tb.verts.length / 7 };
    }
    return { cx, cz, lods, trees, minH: baked.minH, maxH: baked.maxH };
  }
}
