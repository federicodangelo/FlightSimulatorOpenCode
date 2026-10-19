import { describe, expect, test } from 'bun:test';
import { CHUNK_CELL, ChunkStore } from '../src/render/chunks.ts';

describe('ChunkStore', () => {
  test('key packs signed cell coords uniquely', () => {
    const k = ChunkStore.key;
    expect(k(3, -4)).toBe(k(3, -4));
    expect(k(3, -4)).not.toBe(k(-4, 3));
    expect(k(-1, -1)).not.toBe(k(0, 0));
    expect(k(20, -20)).not.toBe(k(-20, 20));
  });

  test('sync on an empty store wants the resR disk sorted near to far', () => {
    const st = new ChunkStore<number>(CHUNK_CELL);
    const resR = CHUNK_CELL * 2.5;
    const missing = st.sync(0, 0, resR, () => {});
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.some((m) => m.cx === 0 && m.cz === 0)).toBe(true);
    for (let i = 1; i < missing.length; i++) {
      expect(missing[i].d2).toBeGreaterThanOrEqual(missing[i - 1].d2);
    }
    for (const m of missing) expect(m.d2).toBeLessThanOrEqual(resR * resR);
    expect(st.size).toBe(0);
  });

  test('filling every wanted cell makes the next sync report nothing missing', () => {
    const st = new ChunkStore<number>(CHUNK_CELL);
    const first = st.sync(123, 456, 1500, () => {});
    for (const m of first) st.set(m.cx, m.cz, m.cx * 1000 + m.cz);
    expect(st.size).toBe(first.length);
    const second = st.sync(123, 456, 1500, () => {});
    expect(second.length).toBe(0);
  });

  test('moving the camera evicts out-of-disk cells through onEvict', () => {
    const st = new ChunkStore<number>(CHUNK_CELL);
    const evicted: number[] = [];
    const near = st.sync(0, 0, CHUNK_CELL * 1.5, (v) => evicted.push(v));
    for (const m of near) st.set(m.cx, m.cz, m.cx + m.cz * 1000);
    expect(evicted.length).toBe(0);
    const sizeBefore = st.size;
    const far = st.sync(20 * CHUNK_CELL, 0, CHUNK_CELL * 1.5, (v) => evicted.push(v));
    expect(evicted.length).toBe(sizeBefore);
    expect(far.length).toBeGreaterThan(0);
    expect(st.size).toBe(0);
    for (const m of far) st.set(m.cx, m.cz, m.cx + m.cz * 1000);
    expect(st.size).toBe(far.length);
    for (const m of far) expect(st.get(m.cx, m.cz)).toBeDefined();
  });

  test('evictRect keeps cells overlapping the square and drops the rest', () => {
    const st = new ChunkStore<number>(100);
    // half=150, cell=100 -> a cell center may be at most 200 from the camera.
    for (let cx = -4; cx <= 4; cx++) {
      for (let cz = -4; cz <= 4; cz++) st.set(cx, cz, cx * 10 + cz);
    }
    const evicted: number[] = [];
    st.evictRect(0, 0, 150, (v) => evicted.push(v));
    for (const e of st.entries()) {
      expect(Math.abs((e.cx + 0.5) * 100)).toBeLessThanOrEqual(200);
      expect(Math.abs((e.cz + 0.5) * 100)).toBeLessThanOrEqual(200);
    }
    expect(st.size).toBeGreaterThan(0);
    expect(st.size + evicted.length).toBe(81);
    expect(st.size).toBe(16);
    expect(st.get(-3, -3)).toBeUndefined();
    expect(st.get(-2, -2)).toBeDefined();
    expect(st.get(1, 1)).toBeDefined();
    expect(st.get(2, 0)).toBeUndefined();
  });

  test('evictRect without onEvict still drops out-of-square cells', () => {
    const st = new ChunkStore<number>(500);
    st.set(0, 0, 1);
    st.set(10, 10, 2);
    st.evictRect(0, 0, 100);
    expect(st.size).toBe(1);
    expect(st.get(0, 0)).toBe(1);
  });

  test('get/set roundtrip, entries expose cell coords, clear empties', () => {
    const st = new ChunkStore<number>(100);
    st.set(-3, 7, 42);
    expect(st.get(-3, 7)).toBe(42);
    expect(st.get(7, -3)).toBeUndefined();
    let seen = 0;
    for (const e of st.entries()) {
      expect(e.cx).toBe(-3);
      expect(e.cz).toBe(7);
      expect(e.value).toBe(42);
      seen++;
    }
    expect(seen).toBe(1);
    st.clear();
    expect(st.size).toBe(0);
    expect(st.get(-3, 7)).toBeUndefined();
  });
});
