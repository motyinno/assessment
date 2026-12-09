import Link from "next/link";
import type { CSSProperties } from "react";
import { Star } from "lucide-react";
import { DAY_ART } from "@/lib/contest/day-art";
import { STORY, type CastId } from "@/lib/contest/story";
import type { DayProgress } from "@/lib/contest/server";
import { TOTAL_DAYS } from "@/lib/contest/schedule";
import { cn } from "@/lib/utils";

/** The tree's dark terminal palette, so the day and the tree feel like one place. */
const T = {
  bg: "#0d1117",
  text: "#c9d1d9",
  dim: "#8b949e",
  faint: "#484f58",
  gold: "#f2cc60",
  red: "#ff7b72",
  green: "#3fb950",
  blue: "#79c0ff",
  snow: "#e6edf3",
};
const BULBS = ["#ff7b72", "#f2cc60", "#3fb950", "#79c0ff", "#d2a8ff"];

// Deterministic "random" so server and client agree.
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
const FLAKES = Array.from({ length: 34 }, (_, i) => ({
  left: rand(i + 11) * 100,
  ch: rand(i + 23) < 0.3 ? "*" : ".",
  dur: 7 + rand(i + 37) * 8,
  delay: -rand(i + 41) * 15,
  drift: (rand(i + 53) - 0.5) * 30,
  rest: 20 + rand(i + 67) * 260,
}));

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/Minsk" });

export function DayHero({
  day,
  title,
  story,
  brief,
  calendar,
}: {
  day: number;
  title: string;
  story: { from: CastId; message: string };
  brief: string;
  calendar: DayProgress[];
}) {
  const slot = calendar.find((d) => d.day === day);
  const left = TOTAL_DAYS - day;
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <Garland />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(360px,480px)]">
        <div className="space-y-4 px-6 py-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-red-600 px-2.5 py-1 font-semibold text-white">
              Day {day} of {TOTAL_DAYS}
            </span>
            {slot && <span className="text-muted-foreground">{dateLabel(slot.opensAt)}</span>}
            <span className="text-muted-foreground">·</span>
            <span className="text-muted-foreground">
              {left === 0 ? "Tonight: the midnight sale" : `${left} working ${left === 1 ? "day" : "days"} to the midnight sale`}
            </span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{title}</h1>
          <StoryMessage from={story.from} message={story.message} />
          <p className="max-w-3xl leading-relaxed text-muted-foreground">{brief}</p>
        </div>
        <DayArt day={day} />
      </div>
      <SeasonPath day={day} calendar={calendar} />
    </section>
  );
}

/** A teammate's message, chat style. */
export function StoryMessage({ from, message }: { from: CastId; message: string }) {
  const who = STORY.cast[from];
  return (
    <div className="flex max-w-3xl gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-600/15 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        {who.initials}
      </span>
      <div className="min-w-0 rounded-2xl rounded-tl-sm border bg-muted/40 px-4 py-3">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{who.name}</span> · {who.role}, {STORY.company}
        </p>
        <p className="mt-1 leading-relaxed">{message}</p>
      </div>
    </div>
  );
}

/** A string of lights along the top edge. */
function Garland() {
  return (
    <div aria-hidden className="relative h-5 overflow-hidden border-b bg-[#0d1117]">
      <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 1000 20">
        <path d="M0 4 Q 25 14 50 4 T 100 4 T 150 4 T 200 4 T 250 4 T 300 4 T 350 4 T 400 4 T 450 4 T 500 4 T 550 4 T 600 4 T 650 4 T 700 4 T 750 4 T 800 4 T 850 4 T 900 4 T 950 4 T 1000 4" fill="none" stroke="#2ea043" strokeWidth="1.2" />
      </svg>
      <div className="absolute inset-0 flex justify-around">
        {Array.from({ length: 40 }, (_, i) => (
          <span
            key={i}
            className="contest-twinkle mt-[7px] size-2 rounded-full"
            style={{ background: BULBS[i % BULBS.length], boxShadow: `0 0 6px ${BULBS[i % BULBS.length]}`, animationDelay: `${((i * 0.37) % 1.6).toFixed(2)}s` }}
          />
        ))}
      </div>
    </div>
  );
}

const colorOf = (ch: string) =>
  ch === "*" ? T.gold : ch === "o" || ch === "@" ? T.red : ch === "#" ? T.green : /\d/.test(ch) ? T.blue : /[A-Za-z$!?]/.test(ch) ? T.text : T.dim;

/** The day's picture in the tree's terminal style, with snow falling behind it. */
function DayArt({ day }: { day: number }) {
  const art = DAY_ART[day];
  if (!art) return null;
  return (
    <div aria-hidden className="relative flex min-h-64 flex-col overflow-hidden border-t lg:border-t-0 lg:border-l" style={{ background: T.bg }}>
      <div className="contest-snow pointer-events-none absolute inset-0 font-mono text-xs" style={{ color: T.snow }}>
        {FLAKES.map((f, i) => (
          <span
            key={i}
            className="absolute -top-3 opacity-60"
            style={{ left: `${f.left}%`, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s`, "--drift": `${f.drift}px`, "--rest": `${f.rest}px` } as CSSProperties}
          >
            {f.ch}
          </span>
        ))}
      </div>
      <span className="absolute top-3 right-4 font-mono text-[11px]" style={{ color: T.faint }}>
        sleighbell · day {String(day).padStart(2, "0")}
      </span>
      <div className="relative flex flex-1 items-center justify-center px-4 py-8">
        <pre className="font-mono text-[12px] leading-[1.35] sm:text-[14px] xl:text-[15px]">
          {art.lines.map((line, y) => (
            <span key={y}>
              {runs(line).map((r, x) => (
                <span key={x} style={{ color: r.color }} className={r.color === T.gold ? "contest-twinkle" : undefined}>
                  {r.text}
                </span>
              ))}
              {"\n"}
            </span>
          ))}
        </pre>
      </div>
      <div className="relative flex items-end justify-between px-5 font-mono text-[13px] leading-[1.2]">
        <Fir />
        <Fir small />
      </div>
      <div className="relative overflow-hidden whitespace-nowrap font-mono text-[13px] leading-none" style={{ color: T.snow }}>
        {"_.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~._.~\"~."}
      </div>
      <p className="relative border-t px-4 py-2 font-mono text-xs" style={{ borderColor: "#30363d", color: T.dim }}>
        <span style={{ color: T.green }}>$</span> {art.caption}
        <span className="contest-blink" style={{ color: T.text }}>
          _
        </span>
      </p>
    </div>
  );
}

/** A little fir for the foreground, in the tree's colours. */
function Fir({ small = false }: { small?: boolean }) {
  const rows = small ? ["  *", " /#\\", "/###\\", " |_|"] : ["   *", "  /#\\", " /###\\", "/#####\\", "  |_|"];
  return (
    <pre className={small ? "opacity-80" : undefined}>
      {rows.map((r, i) => (
        <span key={i}>
          {runs(r).map((x, j) => (
            <span key={j} style={{ color: x.color === T.dim ? T.green : x.color }} className={x.color === T.gold ? "contest-twinkle" : undefined}>
              {x.text}
            </span>
          ))}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}

/** Split a line into runs of one colour, so each run is one span. */
function runs(line: string) {
  const out: Array<{ text: string; color: string }> = [];
  for (const ch of line) {
    const color = ch === " " ? (out.at(-1)?.color ?? T.dim) : colorOf(ch);
    const last = out.at(-1);
    if (last && last.color === color) last.text += ch;
    else out.push({ text: ch, color });
  }
  return out;
}

/** The ten days as a string of baubles: gold when the build passed, ringed for today. */
function SeasonPath({ day, calendar }: { day: number; calendar: DayProgress[] }) {
  return (
    <nav aria-label="Season" className="border-t bg-muted/20 px-6 py-3 lg:px-8">
      <ol className="flex items-center gap-1">
        {calendar.map((d, i) => {
          const current = d.day === day;
          const ball = (
            <span
              className={cn(
                "flex size-7 items-center justify-center rounded-full border font-mono text-[11px] transition-colors",
                d.buildPassed
                  ? "border-amber-500 bg-amber-400/90 text-amber-950"
                  : d.answered > 0
                    ? "border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                    : d.open
                      ? "bg-card text-foreground"
                      : "border-dashed bg-transparent text-muted-foreground",
                current && "ring-2 ring-red-500 ring-offset-2 ring-offset-card",
              )}
            >
              {d.buildPassed ? <Star className="size-3.5 fill-current" /> : d.day}
            </span>
          );
          return (
            <li key={d.day} className="flex flex-1 items-center gap-1 last:flex-none">
              {d.open && !current ? (
                <Link href={`/contest/day/${d.day}`} title={d.title ?? `Day ${d.day}`} className="rounded-full hover:opacity-80">
                  {ball}
                </Link>
              ) : (
                <span title={d.open ? (d.title ?? undefined) : `Day ${d.day} · ${dateLabel(d.opensAt)}`}>{ball}</span>
              )}
              {i < calendar.length - 1 && <span className="h-px flex-1 bg-border" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
