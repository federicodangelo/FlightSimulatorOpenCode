import { describe, expect, test } from 'bun:test';
import { COORD_KEY_LIMIT, coordKey } from '../src/core/key.ts';

// The two packings that used to live in the render and weather modules, kept
// here so the tests can show the aliasing they caused rather than assert it in
// a comment.
const oldChunkKey = (cx: number, cz: number): number => (cx + 512) * 1024 + (cz + 512);
const oldCellKey = (gx: number, gz: number): number => gx * 8192 + gz;

describe('coordKey', () => {
  test('gives every pair in a wide grid its own key', () => {
    const coords = [
      -10000000, -100000, -512, -511, -1, 0, 1, 511, 512, 1024, 9000, 100000, 10000000,
    ];
    const seen = new Set<number>();
    for (const cx of coords) {
      for (const cz of coords) seen.add(coordKey(cx, cz));
    }
    expect(seen.size).toBe(coords.length * coords.length);
  });

  test('pairs that aliased under the old packings stay apart', () => {
    // Chunks and water blocks used (cx + 512) * 1024 + (cz + 512), which only
    // works while cz stays inside [-512, 511]. Outside that band it carries
    // into the cx field and one column of chunks lands on top of another.
    expect(oldChunkKey(0, 1024)).toBe(oldChunkKey(1, 0));
    expect(oldChunkKey(0, -1025)).toBe(oldChunkKey(-1, -1));
    // Weather cells used gx * 8192 + gz, so a cell column past 4096 cells from
    // the origin folded back onto a nearer one.
    expect(oldCellKey(0, 9000)).toBe(oldCellKey(1, 808));

    expect(coordKey(0, 1024)).not.toBe(coordKey(1, 0));
    expect(coordKey(0, -1025)).not.toBe(coordKey(-1, -1));
    expect(coordKey(0, 9000)).not.toBe(coordKey(1, 808));
  });

  test('stays a safe integer across the documented coordinate range', () => {
    const edges = [-COORD_KEY_LIMIT, -1, 0, 1, COORD_KEY_LIMIT];
    for (const cx of edges) {
      for (const cz of edges) {
        const k = coordKey(cx, cz);
        expect(Number.isSafeInteger(k)).toBe(true);
        expect(Math.abs(k)).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
      }
    }
  });

  test('the documented range is far wider than the one that used to collide', () => {
    // 512 chunk columns at 1120 m each is 573 km, and 4096 weather cells at
    // 1024 m is 4194 km — both reachable by a long flight.
    expect(COORD_KEY_LIMIT).toBeGreaterThan(1000000);
  });
});
