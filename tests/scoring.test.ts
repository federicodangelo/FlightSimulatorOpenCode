import { describe, expect, test } from 'bun:test';
import { Scoring } from '../src/core/scoring.ts';

describe('Scoring', () => {
  test('first ring scores base points with combo x1', () => {
    const s = new Scoring();
    s.addRing(1);
    expect(s.score).toBe(1);
    expect(s.combo).toBe(1);
  });

  test('chained rings multiply by combo', () => {
    const s = new Scoring();
    s.addRing(1);
    s.addRing(2);
    s.addRing(3);
    expect(s.combo).toBe(3);
    expect(s.score).toBe(1 * 1 + 2 * 2 + 3 * 3);
  });

  test('combo caps at 9', () => {
    const s = new Scoring();
    for (let i = 0; i < 20; i++) s.addRing(1);
    expect(s.combo).toBe(9);
  });

  test('combo decays after 12s without rings', () => {
    const s = new Scoring();
    s.addRing(1);
    s.update(6);
    expect(s.combo).toBe(1);
    s.update(6.1);
    expect(s.combo).toBe(0);
    expect(s.comboTimer).toBeLessThanOrEqual(0);
  });

  test('ring refreshes combo timer', () => {
    const s = new Scoring();
    s.addRing(1);
    s.update(11);
    s.addRing(1);
    s.update(6);
    expect(s.combo).toBe(2);
  });

  test('reset clears score and combo but keeps best', () => {
    const s = new Scoring(50);
    s.addRing(5);
    s.reset();
    expect(s.score).toBe(0);
    expect(s.combo).toBe(0);
    expect(s.comboTimer).toBe(0);
    expect(s.newBest).toBe(false);
    expect(s.best).toBe(50);
  });

  test('checkBest updates best and newBest flag', () => {
    const s = new Scoring(10);
    s.score = 25;
    expect(s.checkBest()).toBe(true);
    expect(s.best).toBe(25);
    expect(s.newBest).toBe(true);
    s.score = 5;
    expect(s.checkBest()).toBe(false);
    expect(s.newBest).toBe(false);
    expect(s.best).toBe(25);
  });

  test('tie is not a new best', () => {
    const s = new Scoring(10);
    s.score = 10;
    expect(s.checkBest()).toBe(false);
  });
});
