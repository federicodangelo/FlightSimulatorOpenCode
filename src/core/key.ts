// Coordinate pairs — chunk columns, water blocks, weather cells — are the keys
// of the Maps that hold loaded data. Each module used to pack its own pair with
// a bias barely wider than the draw distance, so a long flight eventually
// aliased one pair onto another: a chunk store entry, a baked water block or a
// storm cell silently became a different one, thousands of metres away. One
// packer with a range nobody can reach replaces them all, and the stores can no
// longer drift apart because they call the same function.

/**
 * Half the coordinate range the packing is unique and exact over, comfortably
 * inside the integer range Number can hold exactly. At 1120 m per chunk the
 * limit is tens of millions of kilometres, so the bound never binds in play;
 * stating it is what makes the exactness claim checkable.
 */
export const COORD_KEY_LIMIT = 1 << 24;

const BIAS = 1 << 25;
const STRIDE = BIAS * 2;

/** Pack two signed integer coordinates into a single safe-integer Map key. */
export function coordKey(cx: number, cz: number): number {
  return (cx + BIAS) * STRIDE + (cz + BIAS);
}
