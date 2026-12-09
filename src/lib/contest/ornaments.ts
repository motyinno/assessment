/**
 * The tree's store: what stars buy. Client-safe — the server enforces prices
 * and limits again on purchase. Positions are 0–1 fractions of the scene.
 *
 * Two currencies: a star per quiz answer right on the first try, a gold star
 * per passed build.
 */

export type Currency = "star" | "gold";

export type OrnamentKind =
  | "bauble"
  | "cane"
  | "bell"
  | "gingerbread"
  | "lights"
  | "topper"
  | "present"
  | "snowman"
  | "deer"
  | "sleigh"
  | "snowfall";

export interface OrnamentDef {
  kind: OrnamentKind;
  label: string;
  note: string;
  price: number;
  currency: Currency;
  /** Most of this kind one tree can hold. */
  max: number;
  /** How many the first ones cost nothing — so every tree can start decorated. */
  free?: number;
  colors?: Array<{ id: string; label: string; hex: string }>;
  /** Where a fresh one appears: on the tree, on the ground, in the sky, or fixed. */
  place: "tree" | "ground" | "sky" | "fixed" | "row";
}

const BAUBLE_COLORS = [
  { id: "red", label: "Red", hex: "#e23b3b" },
  { id: "gold", label: "Gold", hex: "#f2b632" },
  { id: "blue", label: "Blue", hex: "#3b82f6" },
  { id: "silver", label: "Silver", hex: "#cbd5e1" },
  { id: "purple", label: "Purple", hex: "#a855f7" },
  { id: "pink", label: "Pink", hex: "#f472b6" },
];

export const PRESENT_COLORS = [
  { id: "red", label: "Red", hex: "#dc2626" },
  { id: "blue", label: "Blue", hex: "#2563eb" },
  { id: "green", label: "Green", hex: "#16a34a" },
  { id: "gold", label: "Gold", hex: "#eab308" },
  { id: "purple", label: "Purple", hex: "#9333ea" },
];

const LIGHT_COLORS = [
  { id: "multi", label: "Multicolor", hex: "#f59e0b" },
  { id: "warm", label: "Warm white", hex: "#fde68a" },
  { id: "blue", label: "Icy blue", hex: "#7dd3fc" },
];

export const ORNAMENTS: OrnamentDef[] = [
  { kind: "bauble", label: "Bauble", note: "Pick a color, drag it anywhere", price: 2, currency: "star", max: 40, free: 3, colors: BAUBLE_COLORS, place: "tree" },
  { kind: "cane", label: "Candy cane", note: "Striped and crooked", price: 3, currency: "star", max: 12, place: "tree" },
  { kind: "bell", label: "Bell", note: "Golden, a little shy", price: 3, currency: "star", max: 12, place: "tree" },
  { kind: "gingerbread", label: "Gingerbread", note: "Smells like deploy day", price: 4, currency: "star", max: 8, place: "tree" },
  { kind: "topper", label: "Star on top", note: "The tree's crown", price: 5, currency: "star", max: 1, place: "fixed" },
  { kind: "lights", label: "String of lights", note: "Drag up and down the tree", price: 6, currency: "star", max: 4, colors: LIGHT_COLORS, place: "row" },
  { kind: "present", label: "Present", note: "Goes under the tree", price: 1, currency: "gold", max: 6, colors: PRESENT_COLORS, place: "ground" },
  { kind: "snowman", label: "Snowman", note: "Keeps the tree company", price: 2, currency: "gold", max: 2, place: "ground" },
  { kind: "deer", label: "Reindeer", note: "Off duty until the 24th", price: 2, currency: "gold", max: 2, place: "ground" },
  { kind: "snowfall", label: "Falling snow", note: "The whole scene, gently", price: 3, currency: "gold", max: 1, place: "fixed" },
  { kind: "sleigh", label: "Santa's sleigh", note: "Flies behind your tree with colleagues' presents", price: 5, currency: "gold", max: 1, place: "fixed" },
];

export const ornamentDef = (kind: string): OrnamentDef | undefined => ORNAMENTS.find((o) => o.kind === kind);

/** Price of the next one of `kind`, given how many the tree already has. */
export function priceOf(def: OrnamentDef, owned: number): number {
  return owned < (def.free ?? 0) ? 0 : def.price;
}

/**
 * The scene is a terminal: a 56 × 56 grid of character cells drawn into a
 * 560 × 700 viewBox (a cell is 10 × 12.5). Ornaments keep free 0–1 positions
 * and snap to the cell under them when drawn.
 */
export const GRID = { cols: 56, rows: 56, cw: 10, ch: 12.5 } as const;
export const SCENE = { w: 560, h: 700, cx: 280 } as const;

/** Tiers in rows, top to bottom: apex row, base row, half-width (cells) at the base. */
export const TIERS = [
  { apex: 5, base: 15, half: 9 },
  { apex: 12, base: 27, half: 16 },
  { apex: 22, base: 40, half: 24 },
] as const;
export const TREE_ROWS = { top: 5, bottom: 40 } as const;
export const TRUNK_ROWS = [41, 42] as const;
export const GROUND_ROW = 43;
/** The prompt line at the bottom of the window. */
export const PROMPT_ROW = 54;

/** A colleague's present is a 5 × 2 box. */
export const GIFT_BOX = { w: 5, h: 2 } as const;

/**
 * Where colleagues' presents sit: left column and bottom row of each box,
 * nearest the trunk first. Staggered rows like a pile; the far sides are left
 * for the owner's snowman and reindeer. Presents beyond these ride in Santa's
 * sleigh.
 */
export const GIFT_SLOTS: ReadonlyArray<{ col: number; row: number }> = (() => {
  const mid = GRID.cols / 2;
  const slots: Array<{ col: number; row: number; d: number }> = [];
  [45, 47, 49, 51].forEach((row, i) => {
    for (let col = i % 2 ? 4 : 1; col + GIFT_BOX.w <= GRID.cols; col += GIFT_BOX.w + 1) {
      const off = Math.abs(col + GIFT_BOX.w / 2 - mid);
      if (off <= 19) slots.push({ col, row, d: off + i * 3 });
    }
  });
  return slots.sort((a, b) => a.d - b.d || a.row - b.row || a.col - b.col).map(({ col, row }) => ({ col, row }));
})();

/** Strings of lights stay on the foliage rows. */
export const LIGHTS_Y = { min: 7.5 / GRID.rows, max: (TREE_ROWS.bottom - 0.5) / GRID.rows } as const;

/** Interior half-width of the foliage on a row, in cells; null off the tree. */
export function rowHalf(row: number): number | null {
  let w = -1;
  for (const t of TIERS) {
    if (row >= t.apex && row <= t.base) w = Math.max(w, Math.round(((row - t.apex) / (t.base - t.apex)) * t.half));
  }
  return w < 0 ? null : w;
}

/** Half-width of the foliage's inside at scene height y, in scene units. */
export function treeHalfWidth(y: number): number {
  return (rowHalf(Math.floor(y / GRID.ch)) ?? 0) * GRID.cw;
}

/** A starting spot for a fresh ornament: spread over the tree, ground or sky. */
export function defaultSpot(def: OrnamentDef, index: number): { x: number; y: number } {
  // Golden-angle spiral, so consecutive purchases don't stack.
  const g = (index * 0.618034) % 1;
  const rowY = (row: number) => (row + 0.5) / GRID.rows;
  switch (def.place) {
    case "tree": {
      const row = TREE_ROWS.top + 3 + Math.floor(g * (TREE_ROWS.bottom - TREE_ROWS.top - 4));
      const half = (rowHalf(row) ?? 0) * GRID.cw * 0.75;
      const x = SCENE.cx + (((index * 0.381966) % 1) * 2 - 1) * half;
      return { x: x / SCENE.w, y: rowY(row) };
    }
    case "row":
      return { x: 0.5, y: rowY(9 + ((index * 7) % 30)) };
    case "ground":
      // Off to the sides: the middle is where colleagues' presents pile up.
      return { x: (index % 2 ? 0.9 : 0.1) + (g - 0.5) * 0.06, y: rowY(PROMPT_ROW - 2) };
    case "sky":
      return { x: 0.25, y: rowY(4) };
    case "fixed":
      return { x: 0.5, y: rowY(TREE_ROWS.top - 1) };
  }
}
