"use client";

import type { PointerEvent as ReactPointerEvent } from "react";
import {
  GIFT_SLOTS,
  GRID,
  GROUND_ROW,
  ornamentDef,
  PRESENT_COLORS,
  PROMPT_ROW,
  rowHalf,
  SCENE,
  TIERS,
  TREE_ROWS,
  TRUNK_ROWS,
} from "@/lib/contest/ornaments";
import type { GiftView, PlacedOrnament } from "@/lib/contest/wallet";
import { cn } from "@/lib/utils";

/**
 * The tree as a night-time terminal: every mark is a character in a 56 × 56
 * grid. Ornaments are ASCII art that snaps to the cell under its saved
 * position; colleagues' presents pile up around the trunk. If the owner
 * bought Santa's sleigh, it flies behind the tree carrying the newest ones
 * (and any that didn't fit underneath).
 */

type Palette = {
  bg: string;
  bar: string;
  border: string;
  text: string;
  dim: string;
  faint: string;
  green: string;
  pine: string;
  trunk: string;
  red: string;
  gold: string;
  blue: string;
  /** The snowman's body. */
  snow: string;
  flake: string;
  orange: string;
  brown: string;
  select: string;
  sky: string;
  moon: string;
  lights: Record<string, string[]>;
};

const C: Palette = {
  bg: "#0d1117",
  bar: "#161b22",
  border: "#30363d",
  text: "#c9d1d9",
  dim: "#8b949e",
  faint: "#484f58",
  green: "#3fb950",
  pine: "#2ea043",
  trunk: "#a5753a",
  red: "#ff7b72",
  gold: "#f2cc60",
  blue: "#79c0ff",
  snow: "#e6edf3",
  flake: "#e6edf3",
  orange: "#f0883e",
  brown: "#d18b47",
  select: "#264f78",
  sky: "#e3e8ef",
  moon: "#f5e6a8",
  lights: { multi: ["#ff7b72", "#f2cc60", "#3fb950", "#79c0ff", "#d2a8ff"], warm: ["#ffe7a3"], blue: ["#79c0ff", "#a5d6ff"] },
};

const FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Deterministic pseudo-random in [0,1), rounded so server and browser agree. */
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return Math.round((x - Math.floor(x)) * 1000) / 1000;
};

const cx = (col: number) => col * GRID.cw + GRID.cw / 2;
const cy = (row: number) => row * GRID.ch + GRID.ch / 2;
/** The trunk is centred between columns 27 and 28. */
const CENTER = GRID.cols / 2;

type Glyph = { col: number; row: number; ch: string };

/** One <text> for a whole layer: each glyph is placed by its own x/y. */
function Layer({ glyphs, fill, opacity, bold }: { glyphs: Glyph[]; fill: string; opacity?: number; bold?: boolean }) {
  if (!glyphs.length) return null;
  return (
    <text
      x={glyphs.map((g) => cx(g.col)).join(" ")}
      y={glyphs.map((g) => cy(g.row)).join(" ")}
      fill={fill}
      opacity={opacity}
      fontWeight={bold ? 700 : 400}
    >
      {glyphs.map((g) => g.ch).join("")}
    </text>
  );
}

// ── The static picture, computed once ─────────────────────────────────────

const MOON = { col: 44, row: 3, lines: ["  _.._", ".' .-'`", "/  /", "|  |", "\\  '.___.;", " '._  _.'", "    ``"] };

function inMoon(col: number, row: number) {
  return row >= MOON.row && row < MOON.row + MOON.lines.length && col >= MOON.col - 1 && col <= MOON.col + 10;
}

function buildTree() {
  const edges: Glyph[] = [];
  const needles: Glyph[] = [];
  const hem: Glyph[] = [];
  for (let row: number = TREE_ROWS.top; row <= TREE_ROWS.bottom; row++) {
    const w = rowHalf(row);
    if (w === null) continue;
    const next = row === TREE_ROWS.bottom ? -1 : rowHalf(row + 1) ?? -1;
    const tierBase = TIERS.some((t) => t.base === row);
    edges.push({ col: CENTER - 1 - w, row, ch: "/" }, { col: CENTER + w, row, ch: "\\" });
    for (let col = CENTER - w; col < CENTER + w; col++) {
      const d = col < CENTER ? CENTER - 1 - col : col - CENTER;
      // A tier's bottom edge, where the next row steps back in.
      if (tierBase && d >= next) {
        hem.push({ col, row, ch: "_" });
        continue;
      }
      const r = rand(row * 41 + col);
      if (r < 0.3) needles.push({ col, row, ch: ["'", ".", "^", ","][Math.floor(r * 13.3) % 4] });
    }
  }
  const [t0, t1] = TRUNK_ROWS;
  const trunk: Glyph[] = [];
  for (let col = CENTER - 3; col <= CENTER + 2; col++) {
    const side = col === CENTER - 3 || col === CENTER + 2;
    if (side) trunk.push({ col, row: t0, ch: "|" });
    trunk.push({ col, row: t1, ch: side ? "|" : "_" });
  }
  // The tree's silhouette, painted in the sky's colour so Santa passes behind it.
  const mask: Array<{ row: number; from: number; to: number }> = [];
  for (let row: number = TREE_ROWS.top; row <= TREE_ROWS.bottom; row++) {
    const w = rowHalf(row);
    if (w !== null) mask.push({ row, from: CENTER - 1 - w, to: CENTER + w });
  }
  for (const row of TRUNK_ROWS) mask.push({ row, from: CENTER - 3, to: CENTER + 2 });
  const ground: Glyph[] = [];
  for (let col = 0; col < GRID.cols; col++) {
    ground.push({ col, row: GROUND_ROW, ch: rand(col + 900) < 0.5 ? "~" : "-" });
    for (let row = GROUND_ROW + 1; row < PROMPT_ROW - 1; row++) {
      const r = rand(row * 53 + col + 1000);
      if (r < 0.1) ground.push({ col, row, ch: r < 0.035 ? "*" : "." });
    }
  }
  // Sky: a few that twinkle, the rest still.
  const sky: Glyph[] = [];
  const twinkle: Glyph[] = [];
  for (let i = 0; i < 70; i++) {
    const col = Math.floor(rand(i + 20) * GRID.cols);
    const row = 3 + Math.floor(rand(i + 60) * 37);
    const w = rowHalf(row);
    if (w !== null && col >= CENTER - 2 - w && col <= CENTER + w + 1) continue;
    const r = rand(i + 140);
    (r < 0.2 ? twinkle : sky).push({ col, row, ch: r < 0.2 ? "*" : r < 0.4 ? "+" : "." });
  }
  return { edges, needles, hem, trunk, mask, ground, sky, twinkle };
}
const TREE = buildTree();

const FLAKES = Array.from({ length: 70 }, (_, i) => ({
  x: Math.round(rand(i + 300) * SCENE.w),
  ch: rand(i + 350) < 0.3 ? "*" : ".",
  dur: 8 + rand(i + 500) * 9,
  delay: -rand(i + 600) * 17,
  drift: (rand(i + 700) - 0.5) * 30,
  rest: 30 + rand(i + 800) * 640,
}));

// ── Ornaments as ASCII art ────────────────────────────────────────────────

interface Art {
  lines: string[];
  /** Colour of the character at (dx, dy) in the art; spaces are skipped. */
  color: (ch: string, hex: string, C: Palette, dx: number, dy: number) => string;
  /** Stand on the anchor cell (ground things) instead of hanging from it. */
  stand?: boolean;
}

/** Santa in his sleigh, four presents aboard, one reindeer pulling. */
const SLEIGH = [
  "   *                   \\\\|//",
  "  /_\\  [#][#]           \\|/",
  ' ("v") [#][#]  ________(  o)*',
  "\\____________/(         .-'",
  " '----------'  |  ____  |",
  "               |_|    |_|",
];
/** Top-left cells of the four presents in the sleigh. */
const SLEIGH_BOXES = [
  [1, 7],
  [1, 10],
  [2, 7],
  [2, 10],
] as const;

function sleighColor(ch: string, C: Palette, dx: number, dy: number, boxes: string[]): string {
  if (dx >= 14) return ch === "*" ? C.red : ch === "o" ? C.text : dy <= 1 ? C.trunk : C.brown; // the reindeer
  if (ch === "#") {
    const i = SLEIGH_BOXES.findIndex(([r, c]) => r === dy && dx > c && dx < c + 2);
    return boxes.length ? boxes[i % boxes.length] : C.green;
  }
  if (ch === "[" || ch === "]") return C.gold;
  if (dy === 0 || ch === '"') return C.snow; // pompom and beard
  if (ch === "v") return C.text;
  if (dy === 4) return C.gold; // runner
  return C.red;
}

const ART: Record<string, Art> = {
  bauble: { lines: ["o"], color: (_, hex) => hex },
  cane: { lines: ["J"], color: (_, __, C) => C.red },
  bell: { lines: ["A"], color: (_, __, C) => C.gold },
  gingerbread: { lines: ["&"], color: (_, __, C) => C.brown },
  present: {
    lines: ["  .\\/.", "[==||==]", "|  ||  |", "|__||__|"],
    // Ribbon and bow in gold, the wrapping in the chosen colour.
    color: (_, hex, C, dx, dy) => (dy === 0 || dx === 3 || dx === 4 ? C.gold : hex),
    stand: true,
  },
  snowman: {
    lines: ["   _===_", "   (o>o)", " \\-( : )-/", "  (  :  )", " (___:___)"],
    color: (ch, _, C, __, dy) =>
      dy === 0 ? C.text : ch === ">" ? C.orange : ch === "o" || ch === ":" ? C.text : "\\-/".includes(ch) && dy === 2 ? C.trunk : C.snow,
    stand: true,
  },
  deer: {
    lines: ["         \\\\|//", "          \\|/", " ________(  o)*", "(         .-'", " |  ____  |", " |_|    |_|"],
    color: (ch, _, C, __, dy) => (ch === "*" ? C.red : ch === "o" ? C.text : dy <= 1 ? C.trunk : C.brown),
    stand: true,
  },
};

/** A colleague's present: smaller than the bought ones, and signed. */
const GIFT_ART: Art = {
  lines: [" _Y_", "[_|_]"],
  color: (ch, hex, C) => (ch === "Y" || ch === "|" ? C.gold : hex),
};

/** Santa's flight path: the row of the sleigh's top, across the middle of the tree. */
const SANTA_ROW = 15;

const LAYER_ORDER = { sky: 0, row: 1, tree: 1, fixed: 1, ground: 2 } as const;

function ornamentHex(kind: string, color: string | null): string {
  return ornamentDef(kind)?.colors?.find((c) => c.id === color)?.hex ?? C.red;
}

function giftHex(color: string) {
  return PRESENT_COLORS.find((c) => c.id === color)?.hex ?? PRESENT_COLORS[0].hex;
}

const snap = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));

/** Where an ornament's art lands: top-left cell and size. */
function artBox(o: PlacedOrnament, art: Art) {
  const width = Math.max(...art.lines.map((l) => l.length));
  const height = art.lines.length;
  // Kept inside the window, however close to the edge it was dragged.
  const col = Math.min(GRID.cols - width, Math.max(0, snap(o.x, GRID.cols) - Math.floor(width / 2)));
  const row = Math.min(PROMPT_ROW - height, Math.max(2, snap(o.y, GRID.rows) - (art.stand ? height - 1 : 0)));
  return { col, row, width, height };
}

function ArtGlyphs({ art, col, row, hex, C }: { art: Art; col: number; row: number; hex: string; C: Palette }) {
  return (
    <>
      {art.lines.flatMap((line, dy) =>
        [...line].map((ch, dx) =>
          ch === " " ? null : (
            <text key={`${dx}-${dy}`} x={cx(col + dx)} y={cy(row + dy)} fill={art.color(ch, hex, C, dx, dy)} fontWeight={700}>
              {ch}
            </text>
          )
        )
      )}
    </>
  );
}

export interface TreeSceneProps {
  ornaments: PlacedOrnament[];
  gifts?: GiftView[];
  className?: string;
  selectedId?: string | null;
  /** Makes ornaments draggable: called on pointer down over one. */
  onGrab?: (id: string, e: ReactPointerEvent<SVGGElement>) => void;
  selectedGiftId?: string | null;
  onGiftClick?: (id: string) => void;
  svgRef?: React.Ref<SVGSVGElement>;
}

/**
 * Someone's tree, drawn as a terminal window. Pure drawing: the editor adds
 * dragging through `onGrab`, other views render it read-only.
 */
export function TreeScene({
  ornaments,
  gifts = [],
  className,
  selectedId,
  onGrab,
  selectedGiftId,
  onGiftClick,
  svgRef,
}: TreeSceneProps) {
  const topper = ornaments.some((o) => o.kind === "topper");
  const snow = ornaments.some((o) => o.kind === "snowfall");
  const sleigh = ornaments.some((o) => o.kind === "sleigh");
  const lights = ornaments.filter((o) => o.kind === "lights");
  // Sky first, then the tree top to bottom, ground things last so nearer ones overlap.
  const layer = (o: PlacedOrnament) => LAYER_ORDER[ornamentDef(o.kind)?.place ?? "tree"];
  const placed = ornaments.filter((o) => ART[o.kind]).sort((a, b) => layer(a) - layer(b) || a.y - b.y);

  const underTree = gifts.slice(0, GIFT_SLOTS.length);
  const inSleigh = sleigh ? gifts.slice(GIFT_SLOTS.length) : [];

  const grab = (o: PlacedOrnament) =>
    onGrab && ornamentDef(o.kind)?.place !== "fixed"
      ? { onPointerDown: (e: ReactPointerEvent<SVGGElement>) => onGrab(o.id, e), style: { cursor: "grab", touchAction: "none" } as const }
      : {};

  const item = (o: PlacedOrnament) => {
    const art = ART[o.kind];
    const box = artBox(o, art);
    return (
      <g key={o.id} {...grab(o)}>
        {/* Blanks the cells underneath; also the thing you grab. */}
        <rect
          x={box.col * GRID.cw}
          y={box.row * GRID.ch}
          width={box.width * GRID.cw}
          height={box.height * GRID.ch}
          fill={selectedId === o.id ? C.select : C.bg}
        />
        <ArtGlyphs art={art} col={box.col} row={box.row} hex={ornamentHex(o.kind, o.color)} C={C} />
      </g>
    );
  };

  const lightsRow = (o: PlacedOrnament) => {
    const row = snap(o.y, GRID.rows);
    const w = Math.max(1, rowHalf(row) ?? 0);
    const set = C.lights[o.color ?? "multi"] ?? C.lights.multi;
    return (
      <g key={o.id} {...grab(o)}>
        <rect x={(CENTER - w) * GRID.cw} y={row * GRID.ch} width={w * 2 * GRID.cw} height={GRID.ch} fill={selectedId === o.id ? C.select : C.bg} />
        {Array.from({ length: w * 2 }, (_, i) => {
          const col = CENTER - w + i;
          return i % 2 ? (
            <text key={col} x={cx(col)} y={cy(row)} fill={C.faint}>
              ~
            </text>
          ) : (
            <text
              key={col}
              x={cx(col)}
              y={cy(row)}
              fill={set[(i / 2) % set.length]}
              fontWeight={700}
              className="contest-twinkle"
              style={{ animationDelay: `${((i * 0.37) % 1.6).toFixed(2)}s` }}
            >
              *
            </text>
          );
        })}
      </g>
    );
  };

  // Newest presents ride in the sleigh: the ones that didn't fit under the tree, or the latest few.
  const sleighColors = (inSleigh.length ? inSleigh : gifts).slice(-SLEIGH_BOXES.length).map((g) => giftHex(g.color));

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${SCENE.w} ${SCENE.h}`}
      className={cn("block select-none", className)}
      role="img"
      aria-label="Christmas tree"
      fontFamily={FONT}
      fontSize={14}
      textAnchor="middle"
      dominantBaseline="central"
    >
      <rect width={SCENE.w} height={SCENE.h} fill={C.bg} />

      <text x={GRID.cw} y={cy(2.4)} fill={C.green} textAnchor="start" fontSize={13}>
        $ <tspan fill={C.text}>./tree --decorate</tspan>
      </text>

      <Layer glyphs={TREE.sky.filter((g) => !inMoon(g.col, g.row))} fill={C.sky} opacity={0.7} />
      {TREE.twinkle
        .filter((g) => !inMoon(g.col, g.row))
        .map((g, i) => (
          <text key={i} x={cx(g.col)} y={cy(g.row)} fill={C.sky} className="contest-twinkle" style={{ animationDelay: `${((i * 0.41) % 1.6).toFixed(2)}s` }}>
            {g.ch}
          </text>
        ))}
      {MOON.lines.map((line, dy) => (
        <text key={dy} x={MOON.col * GRID.cw} y={cy(MOON.row + dy)} fill={C.moon} textAnchor="start" fontWeight={700} xmlSpace="preserve">
          {line}
        </text>
      ))}

      {/* A bought sleigh flies far behind the tree (smaller, dimmer, hidden by it), carrying presents. */}
      {sleigh && (
        <g className="contest-fly">
          <g transform={`translate(0 ${SANTA_ROW * GRID.ch}) scale(0.75)`} opacity={0.6}>
            {SLEIGH.flatMap((line, dy) =>
              [...line].map((ch, dx) =>
                ch === " " ? null : (
                  <text key={`${dx}-${dy}`} x={cx(dx)} y={cy(dy)} fill={sleighColor(ch, C, dx, dy, sleighColors)} fontWeight={700}>
                    {ch}
                  </text>
                )
              )
            )}
            {inSleigh.length > SLEIGH_BOXES.length && (
              <text x={cx(7)} y={cy(-1)} fill={C.dim} textAnchor="start" fontSize={12}>
                +{inSleigh.length - SLEIGH_BOXES.length}
              </text>
            )}
          </g>
        </g>
      )}
      {TREE.mask.map((m) => (
        <rect key={m.row} x={m.from * GRID.cw} y={m.row * GRID.ch} width={(m.to - m.from + 1) * GRID.cw} height={GRID.ch + 0.5} fill={C.bg} />
      ))}

      <Layer glyphs={TREE.needles} fill={C.pine} opacity={0.6} />
      <Layer glyphs={TREE.hem} fill={C.pine} opacity={0.8} />
      <Layer glyphs={TREE.edges} fill={C.green} bold />
      <Layer glyphs={TREE.trunk} fill={C.trunk} bold />
      <Layer glyphs={TREE.ground} fill={C.faint} />

      {lights.map(lightsRow)}
      {placed.map(item)}

      {underTree.map((g, i) => {
        const slot = GIFT_SLOTS[i];
        const row = slot.row - 1;
        const selected = selectedGiftId === g.id;
        return (
          <g
            key={g.id}
            onClick={onGiftClick ? () => onGiftClick(g.id) : undefined}
            style={onGiftClick ? { cursor: "pointer" } : undefined}
          >
            <title>{`From ${g.from.name}: ${g.message}`}</title>
            <rect x={slot.col * GRID.cw} y={row * GRID.ch} width={5 * GRID.cw} height={2 * GRID.ch} fill={selected ? C.select : C.bg} />
            <ArtGlyphs art={GIFT_ART} col={slot.col} row={row} hex={giftHex(g.color)} C={C} />
          </g>
        );
      })}

      {topper ? (
        <text x={SCENE.cx} y={cy(TREE_ROWS.top - 1)} fill={C.gold} fontSize={22} className="contest-twinkle">
          ★
        </text>
      ) : (
        <text x={SCENE.cx} y={cy(TREE_ROWS.top - 1)} fill={C.faint}>
          .
        </text>
      )}

      {snow && (
        <g className="contest-snow" fill={C.flake}>
          {FLAKES.map((f, i) => (
            <text
              key={i}
              x={f.x}
              y={-6}
              opacity={0.9}
              style={{ animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, ["--drift" as string]: `${f.drift}px`, ["--rest" as string]: `${f.rest}px` }}
            >
              {f.ch}
            </text>
          ))}
        </g>
      )}

      {/* Window bar last, so snow falls behind it. */}
      <rect width={SCENE.w} height={GRID.ch * 2} fill={C.bar} />
      <line x1={0} y1={GRID.ch * 2} x2={SCENE.w} y2={GRID.ch * 2} stroke={C.border} />
      {["#ff5f57", "#febc2e", "#28c840"].map((c, i) => (
        <circle key={c} cx={16 + i * 16} cy={GRID.ch} r={4.5} fill={c} />
      ))}
      <text x={SCENE.cx} y={GRID.ch} fill={C.dim} fontSize={12}>
        ~/advent/tree
      </text>

      <text x={GRID.cw} y={cy(PROMPT_ROW)} fill={C.green} textAnchor="start" fontSize={13}>
        ${" "}
        <tspan fill={C.text} className="contest-blink">
          █
        </tspan>
      </text>
      <text x={SCENE.w - GRID.cw} y={cy(PROMPT_ROW)} fill={C.dim} textAnchor="end" fontSize={12}>
        {ornaments.length} {ornaments.length === 1 ? "ornament" : "ornaments"}
        {gifts.length > 0 && ` · ${gifts.length} ${gifts.length === 1 ? "gift" : "gifts"}`}
      </text>
      <rect x={0.5} y={0.5} width={SCENE.w - 1} height={SCENE.h - 1} fill="none" stroke={C.border} />
    </svg>
  );
}
