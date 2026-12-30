import { describe, expect, test } from 'bun:test';
import type { TerrainState } from '../src/core/terrain.ts';
import type { WeatherMirror } from '../src/core/weather.ts';
import type { ChunkJob, ChunkResult, HashFailMsg, ToWorkerMsg } from '../src/render/chunkjobs.ts';
import {
  bakeShadowSamples,
  ChunkScheduler,
  makeShadowSampler,
  SHADOW_SAMPLES,
} from '../src/render/chunkjobs.ts';
import { ChunkStore } from '../src/render/chunks.ts';
import { TS } from '../src/render/mesh/common.ts';

class FakePort {
  public posted: ToWorkerMsg[] = [];

  public postMessage(msg: ToWorkerMsg, _transfer?: Transferable[]): void {
    this.posted.push(msg);
  }

  public jobs(): ChunkJob[] {
    return this.posted.filter((m) => m.t === 'bake') as ChunkJob[];
  }
}

function flatState(gen = 0): TerrainState {
  return { gen, seed: 12345, hscale: 1, treeSeed: 12345, airports: [] };
}

const mw: WeatherMirror = { fieldSeed: 1, windDir: 0, windBase: 0, windSpd: 0 };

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
    const sched = new ChunkScheduler([p0, p1], 1, (cx, cz) => done.push([cx, cz]));
    sched.setState(flatState(0), mw, 0, 0);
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
    // Jobs carry no shadow payload anymore: workers sample their own replica.
    expect(p0.jobs()[0]).toEqual({ t: 'bake', gen: 0, cx: 0, cz: 0 });
    expect(sched.queued).toBe(2);
    expect(sched.inFlight).toBe(2);
    sched.handle(fakeResult(0, 0, 0), 0);
    expect(done).toEqual([[0, 0]]);
    expect(sched.queued).toBe(1);
    expect(p0.jobs().length).toBe(2);
    expect(p0.jobs()[1].gen).toBe(0);
  });

  test('a result for a cell this port never got does not free its slot', () => {
    // Duplicate or stale-generation results used to spend the slot of a job
    // still running, so the port was handed more work than it could answer for.
    const p0 = new FakePort();
    const done: [number, number][] = [];
    const sched = new ChunkScheduler([p0], 1, (cx, cz) => done.push([cx, cz]));
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([{ cx: 0, cz: 0 }]);
    expect(sched.inFlight).toBe(1);
    sched.handle(fakeResult(0, 9, 9), 0);
    expect(sched.inFlight).toBe(1);
    sched.enqueue([{ cx: 1, cz: 0 }]);
    expect(p0.jobs().length).toBe(1);
    expect(sched.queued).toBe(1);
    // The real job still lands, and only then does the slot open up.
    sched.handle(fakeResult(0, 0, 0), 0);
    expect(done).toEqual([[0, 0]]);
    expect(p0.jobs().length).toBe(2);
  });

  test('enqueues each cell only once while pending', () => {
    const p0 = new FakePort();
    const sched = new ChunkScheduler([p0], 1, () => {});
    sched.setState(flatState(0), mw, 0, 0);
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
    const sched = new ChunkScheduler([p0], 1, (cx, cz) => done.push([cx, cz]));
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([{ cx: 4, cz: 4 }]);
    sched.setState(flatState(5), mw, 10, 10);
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
    const sched = new ChunkScheduler([p0], 1, (cx, cz) => done.push([cx, cz]));
    sched.setState(flatState(0), mw, 0, 0);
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

  test('mirrorWeather broadcasts one frame to every port in order', () => {
    const p0 = new FakePort();
    const p1 = new FakePort();
    const sched = new ChunkScheduler([p0, p1], 2, () => {});
    sched.setState(flatState(0), mw, -3, 4);
    sched.mirrorWeather(0.016, 120, 65, -45, 0xdeadbeef);
    sched.mirrorWeather(0.016, 121, 66, -44, 0x12345678);
    for (const p of [p0, p1]) {
      expect(p.posted.map((m) => m.t)).toEqual(['state', 'weatherMirror', 'weatherMirror']);
      const m1 = p.posted[1];
      expect(m1).toEqual({
        t: 'weatherMirror',
        dt: 0.016,
        x: 120,
        y: 65,
        z: -45,
        h: 0xdeadbeef,
      });
    }
    const st = p0.posted[0];
    if (st.t === 'state') {
      expect(st.seedX).toBe(-3);
      expect(st.seedZ).toBe(4);
    }
  });

  test('hashfail routes to onHashFail without releasing the in-flight slot', () => {
    const p0 = new FakePort();
    const fails: [number, number, number][] = [];
    const done: [number, number][] = [];
    const sched = new ChunkScheduler(
      [p0],
      1,
      (cx, cz) => done.push([cx, cz]),
      (port, theirs, mine) => fails.push([port, theirs, mine]),
    );
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([{ cx: 1, cz: 1 }]);
    expect(sched.inFlight).toBe(1);
    const fail: HashFailMsg = { t: 'hashfail', theirs: 7, mine: 9 };
    sched.handle(fail, 0);
    expect(fails).toEqual([[0, 7, 9]]);
    expect(sched.inFlight).toBe(1);
    expect(done).toEqual([]);
    sched.handle(fakeResult(0, 1, 1), 0);
    expect(sched.inFlight).toBe(0);
    expect(done).toEqual([[1, 1]]);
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

describe('ChunkScheduler worker failures', () => {
  test('a failed bake frees the slot without baking anything', () => {
    const p0 = new FakePort();
    const done: [number, number][] = [];
    const sched = new ChunkScheduler([p0], 1, (cx, cz) => done.push([cx, cz]));
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([{ cx: 3, cz: 4 }]);
    expect(sched.inFlight).toBe(1);
    sched.handle({ t: 'jobfail', gen: 0, cx: 3, cz: 4, error: 'boom' }, 0);
    expect(sched.inFlight).toBe(0);
    expect(done).toEqual([]);
    // The cell is still missing from the store, so the next sync asks for it
    // again and the live port gets another shot.
    sched.enqueue([{ cx: 3, cz: 4 }]);
    expect(p0.jobs().length).toBe(2);
  });

  test('a chunk that keeps failing is dropped instead of retried forever', () => {
    const p0 = new FakePort();
    const sched = new ChunkScheduler([p0], 1, () => {});
    sched.setState(flatState(0), mw, 0, 0);
    for (let i = 0; i < 4; i++) {
      sched.enqueue([{ cx: 9, cz: 9 }]);
      sched.handle({ t: 'jobfail', gen: 0, cx: 9, cz: 9, error: 'boom' }, 0);
    }
    expect(p0.jobs().length).toBe(2);
    // Other chunks keep flowing past the quarantined one.
    sched.enqueue([
      { cx: 9, cz: 9 },
      { cx: 10, cz: 10 },
    ]);
    expect(p0.jobs().length).toBe(3);
    expect(p0.jobs()[2].cx).toBe(10);
  });

  test('a dead port hands its in-flight chunks to the surviving port', () => {
    const p0 = new FakePort();
    const p1 = new FakePort();
    const done: [number, number][] = [];
    const sched = new ChunkScheduler([p0, p1], 2, (cx, cz) => done.push([cx, cz]));
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([
      { cx: 0, cz: 0 },
      { cx: 1, cz: 0 },
      { cx: 2, cz: 0 },
    ]);
    expect(p0.jobs().length).toBe(2);
    expect(p1.jobs().length).toBe(1);
    sched.portFailed(0);
    // The two jobs stranded on port 0 are back in play, but port 1 is now at
    // capacity, so one waits for the next result.
    expect(p1.jobs().length).toBe(2);
    expect(sched.queued).toBe(1);
    expect(sched.inFlight).toBe(2);
    sched.handle(fakeResult(0, 1, 0), 1);
    expect(done).toEqual([[1, 0]]);
    expect(p1.jobs().length).toBe(3);
    expect(sched.queued).toBe(0);
    // A retired port is never given new work.
    expect(p0.jobs().length).toBe(2);
    sched.portFailed(0);
    expect(p0.jobs().length).toBe(2);
  });

  test('a replica error from the worker retires that port', () => {
    const p0 = new FakePort();
    const p1 = new FakePort();
    let dead = 0;
    const sched = new ChunkScheduler(
      [p0, p1],
      1,
      () => {},
      undefined,
      () => dead++,
    );
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([
      { cx: 1, cz: 1 },
      { cx: 2, cz: 2 },
    ]);
    expect(sched.inFlight).toBe(2);
    sched.handle({ t: 'workererror', error: 'replica broken' }, 0);
    // Port 0 is retired and its job is waiting at the head of the queue for
    // port 1, which is still busy: the pool stays alive but has one worker
    // fewer, so nothing new may be posted to the broken port.
    expect(dead).toBe(0);
    expect(sched.inFlight).toBe(1);
    expect(sched.queued).toBe(1);
    expect(p0.jobs().length).toBe(1);
    expect(p1.jobs().length).toBe(1);
    sched.handle(fakeResult(0, 2, 2), 1);
    expect(p1.jobs().length).toBe(2);
    expect(p1.jobs()[1].cx).toBe(1);
    expect(sched.queued).toBe(0);
    expect(p0.jobs().length).toBe(1);
  });

  test('losing the last live port reports the pool dead exactly once', () => {
    let dead = 0;
    const p0 = new FakePort();
    const sched = new ChunkScheduler(
      [p0],
      1,
      () => {},
      undefined,
      () => dead++,
    );
    sched.setState(flatState(0), mw, 0, 0);
    sched.enqueue([{ cx: 1, cz: 1 }]);
    expect(sched.inFlight).toBe(1);
    sched.portFailed(0);
    sched.portFailed(0);
    expect(dead).toBe(1);
    sched.enqueue([{ cx: 2, cz: 2 }]);
    expect(p0.jobs().length).toBe(1);
    expect(dead).toBe(1);
  });

  test('a new world clears the quarantine so chunks can bake again', () => {
    const p0 = new FakePort();
    const sched = new ChunkScheduler([p0], 1, () => {});
    sched.setState(flatState(0), mw, 0, 0);
    for (let i = 0; i < 3; i++) {
      sched.enqueue([{ cx: 4, cz: 4 }]);
      sched.handle({ t: 'jobfail', gen: 0, cx: 4, cz: 4, error: 'boom' }, 0);
    }
    expect(p0.jobs().length).toBe(2);
    sched.setState(flatState(1), mw, 0, 0);
    sched.enqueue([{ cx: 4, cz: 4 }]);
    expect(p0.jobs().length).toBe(3);
  });
});
