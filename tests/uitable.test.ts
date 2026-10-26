import { describe, expect, test } from 'bun:test';
import { KEY_ACTIONS } from '../src/core/keymap.ts';
import {
  BH,
  BIND_ROW_H,
  buttonH,
  GAP,
  keyRowH,
  MIN_BUTTON_H,
  PANEL_HEADER,
  panelH,
  VPAD,
} from '../src/ui/layout.ts';

describe('menu panel geometry', () => {
  test('the fixed-height settings menu overflowed a short viewport', () => {
    // What used to be drawn unconditionally: 15 buttons at the 42 px pitch.
    expect(panelH(15)).toBeGreaterThan(800);
  });

  test('row height shrinks only when the viewport needs it', () => {
    expect(buttonH(15, 0, 1000)).toBe(BH);
    const shrunk = buttonH(15, 0, 700);
    expect(shrunk).toBeLessThan(BH);
    expect(panelH(15, 0, shrunk)).toBeLessThanOrEqual(700);
  });

  test('every row count fits every plausible viewport unless the floor binds', () => {
    for (let rows = 1; rows <= 24; rows++) {
      for (const H of [500, 600, 720, 768, 900, 1080, 1440]) {
        const h = buttonH(rows, 0, H);
        const total = panelH(rows, 0, h);
        if (h > MIN_BUTTON_H) expect(total).toBeLessThanOrEqual(H);
        expect(h).toBeGreaterThanOrEqual(MIN_BUTTON_H);
        expect(h).toBeLessThanOrEqual(BH);
      }
    }
  });

  test('a squeezed panel never drops below the readable floor', () => {
    expect(buttonH(40, 0, 300)).toBe(MIN_BUTTON_H);
  });

  test('the key-bindings list fits a short viewport as well', () => {
    const H = 700;
    const rows = KEY_ACTIONS.length;
    const gaps = 3 * GAP;
    // The old layout: fixed 30 px rows and two fixed 42 px buttons.
    expect(panelH(2, rows * BIND_ROW_H + 2 * GAP)).toBeGreaterThan(H);
    const rowH = keyRowH(rows, gaps + 2 * BH, H);
    expect(rowH).toBeLessThan(BIND_ROW_H);
    const btnH = buttonH(2, rows * rowH + gaps, H);
    expect(panelH(2, rows * rowH + gaps, btnH)).toBeLessThanOrEqual(H);
  });

  test('panel height accounts for padding, header, rows and gaps', () => {
    expect(panelH(1, 0, 40)).toBe(2 * VPAD + PANEL_HEADER + 40);
    expect(panelH(3, 20, 30)).toBe(2 * VPAD + PANEL_HEADER + 20 + 3 * 30 + 2 * GAP);
    expect(panelH(0)).toBe(2 * VPAD + PANEL_HEADER);
  });
});
