"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Circle,
  Minus,
  Plus,
  Star,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/contest/sim";
import type { BuildChoices, BuildPreview, BuildView, KnobView, SimResult } from "@/lib/contest/types";
import { FlowDiagram } from "./flow-diagram";
import { SimChart } from "./sim-chart";
import { cn } from "@/lib/utils";

/** How long a replay sweeps across the scenario. */
const REPLAY_MS = 3200;

interface Props {
  day: number;
  /** The build as data; its model runs on the server. */
  build: BuildView;
  startChoices: BuildChoices;
  startPreview: BuildPreview;
  initial: {
    runs: number;
    passedAt: string | null;
    lastChoices: BuildChoices | null;
  };
}

export function BuildSimulator({ day, build, startChoices, startPreview, initial }: Props) {
  const [choices, setChoices] = useState<BuildChoices>(startChoices);
  const [preview, setPreview] = useState<BuildPreview>(startPreview);
  const [result, setResult] = useState<SimResult | null>(null);
  const [ranWith, setRanWith] = useState<string | null>(null);
  const [passedAt, setPassedAt] = useState(initial.passedAt);
  const [justPassed, setJustPassed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [specOpen, setSpecOpen] = useState(false);

  const total = result ? result.points[result.points.length - 1].t : 60;
  const done = result !== null && progress >= total;
  const dirty = result !== null && ranWith !== JSON.stringify(choices);
  const cost = preview.monthlyCost;

  // Cost, diagram and which knobs apply come from the server as knobs move.
  const key = JSON.stringify(choices);
  const shown = useRef(JSON.stringify(startChoices));
  useEffect(() => {
    if (key === shown.current) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/contest/days/${day}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choices: JSON.parse(key) }),
        signal: ctrl.signal,
      }).catch(() => null);
      if (!res?.ok) return;
      const next = (await res.json()) as BuildPreview;
      shown.current = key;
      setPreview(next);
    }, 120);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, day]);

  // Sweep `progress` from where it is to the end while playing.
  const raf = useRef<number>();
  useEffect(() => {
    if (!playing || !result) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setProgress((p) => {
        const next = Math.min(total, p + (dt / REPLAY_MS) * total);
        if (next >= total) setPlaying(false);
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current!);
  }, [playing, result, total]);

  async function replay() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/contest/days/${day}/build`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choices }),
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(body?.error?.message ?? "Couldn't run the replay");
      setResult(body.result);
      setRanWith(JSON.stringify(choices));
      setPassedAt(body.passedAt);
      setJustPassed(Boolean(body.firstPass));
      setProgress(0);
      setPlaying(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't run the replay");
    } finally {
      setRunning(false);
    }
  }

  const set = (id: string, v: string | number) =>
    setChoices((c) => ({ ...c, [id]: v }));
  const status = !result
    ? "Not run yet"
    : !done
      ? "Replaying…"
      : dirty
        ? "Changed — replay to check"
        : result.passed
          ? "All checks pass"
          : "Some checks fail";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href={`/contest/day/${day}`}
          className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted"
        >
          <ChevronLeft className="size-4" /> Day {day}
        </Link>
        {passedAt && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-sm font-medium text-amber-700 dark:text-amber-400">
            <Star className="size-4 fill-current" /> Gold star earned
          </span>
        )}
      </div>

      <div className="max-w-3xl space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{build.title}</h1>
        <p className="text-lg leading-relaxed text-muted-foreground">
          {build.story}
        </p>
      </div>

      <section className="rounded-xl border bg-card px-5 py-4">
        <h2 className="font-semibold">Your task</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Find a setup that passes every check below. There&apos;s no single
          &quot;right&quot; architecture to name — you prove it works by
          replaying the traffic and watching the numbers.
        </p>
        <ol className="mt-3 grid gap-3 text-sm sm:grid-cols-2 2xl:grid-cols-4">
          {[
            [
              "Change the setup",
              "Pick the options on the right. Every server costs money; the monthly total is at the top.",
            ],
            [
              "Run the scenario",
              `We replay ${build.startClock} onward, minute by minute, including the spike.`,
            ],
            [
              "Read the charts",
              "The black line is the limit. The curve turns orange where it crosses it.",
            ],
            [
              "Pass every check",
              "All green earns the gold star. Replays are free, so experiment.",
            ],
          ].map(([title, text], i) => (
            <li key={title} className="flex gap-3 rounded-lg bg-muted/40 p-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-mono text-xs text-primary-foreground">
                {i + 1}
              </span>
              <span>
                <span className="block font-medium">{title}</span>
                <span className="text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {justPassed && (
        <div className="rounded-xl border-2 border-amber-500/60 bg-amber-500/10 px-5 py-4">
          <p className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
            <Star className="size-5 fill-current" /> Every check passes — gold
            star!
          </p>
          <p className="mt-1 text-sm">
            You can keep tweaking; the star is yours either way.
          </p>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3">
          <Button onClick={replay} disabled={running}>
            {running
              ? "Running…"
              : result
                ? "Replay with your changes"
                : "Run the scenario"}
          </Button>
          <Button
            variant="secondary"
            disabled={!result || done}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? "Pause" : "Resume"}
          </Button>
          <input
            type="range"
            aria-label="Scenario time"
            min={0}
            max={total}
            step={0.5}
            value={progress}
            disabled={!result}
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number(e.target.value));
            }}
            className="min-w-[120px] flex-1 accent-primary"
          />
          <span className="font-mono text-sm text-muted-foreground">
            {status}
          </span>
          <span
            className={cn(
              "font-mono text-sm font-semibold",
              cost > build.budget && "text-orange-600",
            )}
          >
            {money(cost)}{" "}
            <span className="font-normal text-muted-foreground">a month</span>
          </span>
        </div>

        <div className="grid xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="@container min-w-0 space-y-6 p-5">
            <FlowDiagram nodes={preview.diagram} dense />
            <div className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-3">
              {build.series.map((s) => (
                <SimChart
                  key={s.id}
                  def={s}
                  points={result?.points ?? []}
                  upTo={progress}
                  totalMinutes={total}
                  startClock={build.startClock}
                  event={build.event}
                />
              ))}
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <ul className="divide-y border-t">
              {(
                result?.checks ??
                build.spec.pass.map((label, i) => ({
                  id: String(i),
                  label,
                  pass: false,
                  detail: "",
                }))
              ).map((c) => {
                const known = done && !dirty;
                return (
                  <li key={c.id} className="py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-3">
                        {!known ? (
                          <Circle className="size-4 text-muted-foreground" />
                        ) : c.pass ? (
                          <Check className="size-4 text-emerald-600" />
                        ) : (
                          <X className="size-4 text-orange-600" />
                        )}
                        {c.label}
                      </span>
                      <span className="font-mono text-sm text-muted-foreground">
                        {known ? c.detail : "Replay to check"}
                      </span>
                    </div>
                    {known && !c.pass && build.hints?.[c.id] && (
                      <p className="mt-1 pl-7 text-sm text-orange-700 dark:text-orange-400">
                        {build.hints[c.id]}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <aside className="grid gap-6 border-t p-5 sm:grid-cols-2 xl:block xl:space-y-6 xl:border-l xl:border-t-0">
            {build.knobs
              .filter((k) => !preview.hidden.includes(k.id))
              .map((k) => (
                <Knob
                  key={k.id}
                  knob={k}
                  value={choices[k.id]}
                  onChange={(v) => set(k.id, v)}
                />
              ))}
          </aside>
        </div>
      </section>

      <section className="rounded-xl border bg-card">
        <button
          type="button"
          onClick={() => setSpecOpen((v) => !v)}
          className="flex w-full items-center gap-2 px-5 py-3.5 text-left"
        >
          <ChevronDown
            className={cn(
              "size-4 transition-transform",
              !specOpen && "-rotate-90",
            )}
          />
          <span className="font-semibold">Spec</span>
          <span className="text-sm text-muted-foreground">
            Everything the test checks is here
          </span>
        </button>
        {specOpen && (
          <div className="space-y-5 border-t px-5 py-4 text-sm leading-relaxed">
            <div>
              <h3 className="mb-2 font-semibold">What you know</h3>
              <ul className="list-disc space-y-1.5 pl-5">
                {build.spec.know.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">To pass</h3>
              <ul className="list-disc space-y-1 pl-5">
                {build.spec.pass.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
            </div>
            {build.spec.links?.length ? (
              <div className="border-t pt-4">
                <p className="mb-2 text-muted-foreground">In practice</p>
                {build.spec.links.map((l) => (
                  <p key={l.url}>
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium underline underline-offset-2"
                    >
                      {l.title}
                    </a>
                    <span className="block text-muted-foreground">
                      {l.note}
                    </span>
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

function Knob({
  knob,
  value,
  onChange,
}: {
  knob: KnobView;
  value: string | number;
  onChange: (v: string | number) => void;
}) {
  if (knob.kind === "choice") {
    return (
      <div>
        <h3 className="mb-2 font-semibold">{knob.label}</h3>
        <div className="overflow-hidden rounded-lg border">
          {knob.options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onChange(o.id)}
              className={cn(
                "block w-full border-b px-4 py-2.5 text-left last:border-b-0",
                value === o.id
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-muted",
              )}
            >
              <span className="block text-sm font-medium">{o.label}</span>
              <span
                className={cn(
                  "block font-mono text-[11px]",
                  value === o.id
                    ? "text-primary-foreground/80"
                    : "text-muted-foreground",
                )}
              >
                {o.detail}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  const n = Number(value);
  return (
    <div>
      <h3 className="mb-2 font-semibold">{knob.label}</h3>
      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-md border">
          <button
            type="button"
            aria-label={`Fewer ${knob.label}`}
            disabled={n <= knob.min}
            onClick={() => onChange(n - 1)}
            className="px-2.5 py-2 hover:bg-muted disabled:opacity-40"
          >
            <Minus className="size-3.5" />
          </button>
          <span className="w-10 text-center font-mono text-sm">×{n}</span>
          <button
            type="button"
            aria-label={`More ${knob.label}`}
            disabled={n >= knob.max}
            onClick={() => onChange(n + 1)}
            className="px-2.5 py-2 hover:bg-muted disabled:opacity-40"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        <span className="text-xs text-muted-foreground">{knob.detail}</span>
      </div>
    </div>
  );
}
