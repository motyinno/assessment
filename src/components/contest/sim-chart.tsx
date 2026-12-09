import type { SeriesDef, SimPoint } from "@/lib/contest/types";

const W = 320;
const H = 160;
const PAD = { l: 40, r: 8, t: 10, b: 24 };

function clockLabel(start: string, minutes: number) {
  const [h, m] = start.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${Math.floor(total / 60) % 24}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * One series over the scenario: the pass line, the event marker, and the curve
 * drawn up to `upTo` minutes (so a replay can sweep across).
 */
export function SimChart({
  def,
  points,
  upTo,
  totalMinutes,
  startClock,
  event,
}: {
  def: SeriesDef;
  points: SimPoint[];
  upTo: number;
  totalMinutes: number;
  startClock: string;
  event?: { t: number; label: string };
}) {
  const visible = points.filter((p) => p.t <= upTo);
  const dataMax = Math.max(0, ...points.map((p) => p.values[def.id] ?? 0));
  const yMax = def.max ?? (Math.max(def.threshold ?? 0, dataMax) * 1.15 || 1);
  const x = (t: number) => PAD.l + (t / totalMinutes) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - Math.min(v, yMax) / yMax) * (H - PAD.t - PAD.b);
  const path = visible.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.values[def.id] ?? 0).toFixed(1)}`).join(" ");
  const over = def.threshold !== undefined && visible.some((p) => (p.values[def.id] ?? 0) > def.threshold!);
  const ticks = [0, totalMinutes / 2, totalMinutes];

  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-sm text-muted-foreground">{def.label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={def.label}>
        {def.threshold !== undefined && (
          <rect x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={y(def.threshold) - PAD.t} className="fill-orange-500/[0.06]" />
        )}
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-border" />
        <text x={PAD.l - 6} y={PAD.t + 4} textAnchor="end" className="fill-muted-foreground font-mono text-[9px]">
          {Math.round(yMax)}
        </text>
        <text x={PAD.l - 6} y={H - PAD.b} textAnchor="end" className="fill-muted-foreground font-mono text-[9px]">
          0
        </text>
        {def.threshold !== undefined && (
          <>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(def.threshold)} y2={y(def.threshold)} className="stroke-foreground" strokeWidth={1.25} />
            <text x={PAD.l - 6} y={y(def.threshold) + 3} textAnchor="end" className="fill-foreground font-mono text-[9px] font-semibold">
              {def.threshold}
              {def.unit === "%" ? "%" : ""}
            </text>
          </>
        )}
        {event && (
          <>
            <line x1={x(event.t)} x2={x(event.t)} y1={PAD.t} y2={H - PAD.b} className="stroke-muted-foreground" strokeDasharray="2 3" />
            <text x={x(event.t) + 4} y={PAD.t + 10} className="fill-muted-foreground text-[9px]">
              {event.label}
            </text>
          </>
        )}
        {path && (
          <path d={path} fill="none" strokeWidth={1.75} strokeLinejoin="round" className={over ? "stroke-orange-500" : "stroke-sky-500"} />
        )}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - 8} textAnchor={t === 0 ? "start" : t === totalMinutes ? "end" : "middle"} className="fill-muted-foreground font-mono text-[9px]">
            {clockLabel(startClock, t)}
          </text>
        ))}
      </svg>
      <p className="-mt-1 text-right font-mono text-[10px] text-muted-foreground">{def.unit}</p>
    </figure>
  );
}
