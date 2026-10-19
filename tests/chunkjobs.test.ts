import { describe, expect, test } from 'bun:test';
import type { TerrainState } from '../src/core/terrain.ts';
import type { ChunkJob, ChunkResult, StateMsg } from '../src/render/chunkjobs.ts';
import {
  bakeShadowSamples,
  ChunkScheduler,
  makeShadowSampler,
  SHADOW_SAMPLES,
} from '../src/render/chunkjobs.ts';
import { ChunkStore } from '../src/render/chunks.ts';
import { TS } from '../src/render/mesh/common.ts';

class FakePort {
  public posted: (StateMsg | ChunkJob)[] = [];

  public postMessage(msg: StateMsg | ChunkJob, _transfer?: Transferable[]): void {
    this.posted.push(msg);
  }

  public jobs(): ChunkJob[] {
    return this.posted.filter((m) => m.t === 'bake') as ChunkJob[];
  }
}

function flatState(gen = 0): TerrainState {
  return { gen, seed: 12345, hscale: 1, treeSeed: 12345, airports: [] };
}

function fakeResult(gen: number, cx: number, cz: number): ChunkResult {
  return {
    t: 'baked',
    gen,
    cx,
    cz,
    baked: { lods: [], minH: 0, maxH: 0 },
    trees: { verts: new Float32Array(0), nTrees: 0 },
  };
}

describe('ChunkScheduler', () => {
  test('key packing matches ChunkStore', () => {
    expect(ChunkScheduler.key(-5, 7)).toBe(ChunkStore.key(-5, 7));
    expect(ChunkScheduler.key(511, 511)).toBe(ChunkStore.key(511, 511));
  });

  test('broadcasts state, dispatches up to cap round-robin and refills on results', () => {
    const p0 = new FakePort();
    const p1 = new FakePort();
    const done: [number, number][] = [];
    const sched = new ChunkScheduler(
      [p0, p1],
      1,
      () => 0.9,
      (cx, cz) => done.push([cx, cz]),
    );
    sched.setState(flatState(0));
    expect(p0.posted[0].t).toBe('state');
    expect(p1.posted[0].t).toBe('state');
    sched.enqueue([
      { cx: 0, cz: 0 },
      { cx: 1, cz: 0 },
      { cx: 0, cz: 1 },
      { cx: 1, cz: 1 },
    ]);
    expect(p0.jobs().length).toBe(1);
    expect(p1.jobs().length).toBe(1);
    expect(sched.queued).toBe(2);
    expect(sched.inFlight).toBe(2);
    sched.handle(fakeResult(0, 0, 0), 0);
    expect(done).toEqual([[0, 0]]);
    expect(sched.queued).toBe(1);
    expect(p0.jobs().length).toBe(2);
    expect(p0.jobs()[1].gen).toBe(0);
  });

  test('enqueues each cell only once while pending', () => {
    const p0 = new FakePort();
    const sched = new ChunkScheduler(
      [p0],
      1,
      () => 0.9,
      () => {},
    );
    sched.setState(flatState(0));
    sched.enqueue([{ cx: 2, cz: 3 }]);
    sched.enqueue([
      { cx: 2, cz: 3 },
      { cx: 2, cz: 3 },
    ]);
    expect(p0.jobs().length).toBe(1);
    expect(sched.queued).toBe(0);
  });

  test('setState clears queued jobs and discards results from a stale gen', () => {
    const p0 = new FakePort();
    const done: [number, number][] = [];
    const sched = new ChunkScheduler(
      [p0],
      1,
      () => 0.9,
      (cx, cz) => done.push([cx, cz]),
    );
    sched.setState(flatState(0));
    sched.enqueue([{ cx: 4, cz: 4 }]);
    sched.setState(flatState(5));
    expect(p0.posted.filter((m) => m.t === 'state').length).toBe(2);
    expect(sched.queued).toBe(0);
    expect(sched.inFlight).toBe(0);
    sched.handle(fakeResult(0, 4, 4), 0);
    expect(done).toEqual([]);
    sched.enqueue([{ cx: 4, cz: 4 }]);
    const job = p0.jobs()[p0.jobs().length - 1];
    expect(job.gen).toBe(5);
    sched.handle(fakeResult(5, 4, 4), 0);
    expect(done).toEqual([[4, 4]]);
  });

  test('dropped (evicted) cells are discarded on arrival and re-enqueueable', () => {
    const p0 = new FakePort();
    const done: [number, number][] = [];
    const sched = new ChunkScheduler(
      [p0],
      1,
      () => 0.9,
      (cx, cz) => done.push([cx, cz]),
    );
    sched.setState(flatState(0));
    sched.enqueue([
      { cx: 3, cz: 4 },
      { cx: 3, cz: 5 },
    ]);
    sched.drop(3, 5);
    sched.handle(fakeResult(0, 3, 4), 0);
    expect(done).toEqual([[3, 4]]);
    expect(p0.jobs().length).toBe(1);
    sched.handle(fakeResult(0, 3, 5), 0);
    expect(done).toEqual([[3, 4]]);
    sched.enqueue([{ cx: 3, cz: 5 }]);
    expect(p0.jobs().length).toBe(2);
  });
});

describe('shadow samples', () => {
  test('covers the full vertex lattice of every LOD grid with 17*17 floats', () => {
    const seen: [number, number][] = [];
    const fn = (x: number, z: number): number => {
      seen.push([x, z]);
      return x * 4096 + z;
    };
    const x0 = -1120;
    const z0 = 2240;
    const samples = bakeShadowSamples(x0, z0, fn);
    expect(samples.length).toBe(SHADOW_SAMPLES);
    expect(seen.length).toBe(SHADOW_SAMPLES);
    for (const [x, z] of seen) {
      expect((x - x0) % TS).toBe(0);
      expect((z - z0) % TS).toBe(0);
      expect(x - x0).toBeGreaterThanOrEqual(0);
      expect(z - z0).toBeGreaterThanOrEqual(0);
    }
    const sampler = makeShadowSampler(x0, z0, samples);
    for (const mult of [1, 2, 4]) {
      const step = TS * mult;
      const n = 16 / mult;
      for (let a = 0; a <= n; a++) {
        for (let b = 0; b <= n; b++) {
          const x = x0 + a * step;
          const z = z0 + b * step;
          expect(sampler(x, z)).toBe(fn(x, z));
        }
      }
    }
  });
});
