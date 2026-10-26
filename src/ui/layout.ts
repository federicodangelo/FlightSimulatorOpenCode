// Pure menu geometry: no canvas, no DOM. The panel maths lives here so the
// "does this menu fit the viewport" question is testable and so a menu's row
// heights and its hit rectangles can never drift apart.

export const BW = 280;
export const BH = 42;
export const GAP = 10;
export const VPAD = 38;
export const PANEL_HEADER = 40;
export const BIND_ROW_H = 30;

// Lower bounds for a squeezed menu. Below these a row is unreadable, so the
// panel is allowed to overflow instead — that only happens on viewports far
// shorter than any realistic window.
export const MIN_BUTTON_H = 18;
export const MIN_ROW_H = 16;

function fitRowH(
  rows: number,
  extra: number,
  viewportH: number,
  maxH: number,
  minH: number,
  gap: number,
): number {
  if (rows <= 0) return maxH;
  const fixed = 2 * VPAD + PANEL_HEADER + extra + (rows - 1) * gap;
  return Math.max(minH, Math.min(maxH, Math.floor((viewportH - fixed) / rows)));
}

/**
 * Height of one menu button when a panel holds `rows` buttons plus `extra`
 * pixels of other content (headers, tags, non-button rows) inside a viewport
 * of `viewportH` pixels. Returns BH when there is room; shrinks towards
 * MIN_BUTTON_H when there is not, so the last row — usually Back — stays on
 * screen and clickable instead of falling below the bottom edge.
 */
export function buttonH(rows: number, extra: number, viewportH: number): number {
  return fitRowH(rows, extra, viewportH, BH, MIN_BUTTON_H, GAP);
}

/**
 * Height of one key-binding row. Those rows stack without a gap between them,
 * hence the zero gap pitch.
 */
export function keyRowH(rows: number, extra: number, viewportH: number): number {
  return fitRowH(rows, extra, viewportH, BIND_ROW_H, MIN_ROW_H, 0);
}

/** Total height of a panel of `rows` buttons of height `rowH`. */
export function panelH(rows: number, extra = 0, rowH = BH): number {
  const r = Math.max(0, rows);
  return 2 * VPAD + PANEL_HEADER + extra + r * rowH + Math.max(0, r - 1) * GAP;
}
