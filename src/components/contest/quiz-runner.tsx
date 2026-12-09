"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ExternalLink, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import type {
  DesignDoc,
  PublicQuestion,
  QuizAnswer,
  QuizReveal,
} from "@/lib/contest/types";
import { evaluate, formatNumber } from "@/lib/contest/calc";
import { DesignDocPanel } from "./design-doc";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<PublicQuestion["kind"], string> = {
  choice: "Design choice",
  estimate: "Estimate",
  matching: "Matching",
};

interface Props {
  day: number;
  doc: DesignDoc;
  questions: PublicQuestion[];
  initialReveals: Record<string, QuizReveal>;
}

export function QuizRunner({ day, doc, questions, initialReveals }: Props) {
  const router = useRouter();
  const [reveals, setReveals] = useState(initialReveals);
  const firstOpen = questions.findIndex((q) => !initialReveals[q.id]);
  const [index, setIndex] = useState(firstOpen === -1 ? 0 : firstOpen);
  const [drafts, setDrafts] = useState<Record<string, QuizAnswer | undefined>>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = questions[index];
  const shown = reveals[q.id];
  const draft = drafts[q.id];
  const isLast = index === questions.length - 1;
  const allDone = questions.every((x) => reveals[x.id]);

  const setDraft = (a: QuizAnswer | undefined) =>
    setDrafts((d) => ({ ...d, [q.id]: a }));

  async function submit() {
    if (!draft) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/contest/days/${day}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: q.id, answer: draft }),
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(body?.error?.message ?? "Couldn't check the answer");
      setReveals((r) => ({ ...r, [q.id]: body.reveal as QuizReveal }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check the answer");
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    if (isLast && allDone) {
      router.push(`/contest/day/${day}`);
      router.refresh();
      return;
    }
    if (isLast) {
      const open = questions.findIndex((x) => !reveals[x.id]);
      setIndex(open === -1 ? 0 : open);
    } else setIndex(index + 1);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <Link
          href={`/contest/day/${day}`}
          className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted"
        >
          <ChevronLeft className="size-4" /> Day {day}
        </Link>
        <div className="flex flex-1 justify-center gap-1">
          {questions.map((x, i) => {
            const r = reveals[x.id];
            return (
              <button
                key={x.id}
                type="button"
                aria-label={`Question ${i + 1}`}
                onClick={() => setIndex(i)}
                className={cn(
                  "h-2.5 w-10 rounded-sm border transition-colors sm:w-16",
                  !r && "bg-muted",
                  r?.correct && "border-emerald-600 bg-emerald-500",
                  r && !r.correct && "contest-hatch border-orange-600",
                  i === index &&
                    "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                )}
              />
            );
          })}
        </div>
        <span className="font-mono text-sm text-muted-foreground">
          {index + 1} of {questions.length}
        </span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        <section className="flex flex-col rounded-xl border-2 border-primary/70 bg-card">
          <header className="flex items-center justify-between border-b px-5 py-3">
            <span className="font-semibold">Q{index + 1}</span>
            <span className="text-sm text-muted-foreground">
              {KIND_LABEL[q.kind]}
            </span>
          </header>
          <div className="flex-1 space-y-5 px-5 py-5">
            <h2 className="text-xl font-medium leading-snug">{q.prompt}</h2>
            {q.kind === "choice" && (
              <ChoiceBody
                key={q.id}
                q={q}
                draft={draft}
                reveal={shown}
                onChange={setDraft}
              />
            )}
            {q.kind === "estimate" && (
              <EstimateBody
                key={q.id}
                q={q}
                draft={draft}
                reveal={shown}
                onChange={setDraft}
              />
            )}
            {q.kind === "matching" && (
              <MatchingBody
                key={q.id}
                q={q}
                draft={draft}
                reveal={shown}
                onChange={setDraft}
              />
            )}
            {shown && <RevealBox reveal={shown} />}
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <footer className="flex items-center justify-between border-t border-dashed px-5 py-4">
            <Button
              variant="outline"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              <ChevronLeft className="size-4" /> Previous
            </Button>
            {shown ? (
              <Button onClick={next}>
                {isLast && allDone
                  ? "Back to the day"
                  : isLast
                    ? "Unanswered question"
                    : "Next question"}
              </Button>
            ) : (
              <Button onClick={submit} disabled={!draft || submitting}>
                {submitting ? "Checking…" : "Check answer"}
              </Button>
            )}
          </footer>
        </section>

        <div className="space-y-4">
          {q.learn && (
            <a
              href={q.learn.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3 text-sm hover:bg-muted/50"
            >
              <span>
                <span className="mr-2 font-semibold text-primary">Learn</span>
                <span className="underline underline-offset-2">
                  {q.learn.title}
                </span>
              </span>
              <ExternalLink className="size-4 text-muted-foreground" />
            </a>
          )}
          <DesignDocPanel doc={doc} />
        </div>
      </div>
    </div>
  );
}

function RevealBox({ reveal }: { reveal: QuizReveal }) {
  return (
    <div
      className={cn(
        "rounded-lg border-2 px-4 py-3",
        reveal.correct
          ? "border-emerald-600/70 bg-emerald-500/5"
          : "border-orange-600/70 bg-orange-500/5",
      )}
    >
      <p
        className={cn(
          "flex items-center gap-1.5 font-semibold",
          reveal.correct
            ? "text-emerald-700 dark:text-emerald-400"
            : "text-orange-700 dark:text-orange-400",
        )}
      >
        {reveal.correct ? (
          <>
            <Star className="size-4 fill-current" /> Correct · +1 star
          </>
        ) : (
          "Not quite"
        )}
      </p>
      {reveal.expected !== undefined && (
        <p className="mt-1 font-mono text-sm">
          Expected ≈ {formatNumber(reveal.expected)}
        </p>
      )}
      <p className="mt-1.5 text-sm leading-relaxed">{reveal.explanation}</p>
    </div>
  );
}

// ── Choice ────────────────────────────────────────────────────────────────

type BodyProps<K extends PublicQuestion["kind"]> = {
  q: Extract<PublicQuestion, { kind: K }>;
  draft: QuizAnswer | undefined;
  reveal: QuizReveal | undefined;
  onChange: (a: QuizAnswer | undefined) => void;
};

function ChoiceBody({ q, draft, reveal, onChange }: BodyProps<"choice">) {
  const picked = reveal
    ? reveal.answer.kind === "choice"
      ? reveal.answer.optionId
      : null
    : draft?.kind === "choice"
      ? draft.optionId
      : null;
  return (
    <div className="space-y-2.5">
      {q.options.map((o, i) => {
        const isPicked = picked === o.id;
        const isCorrect = reveal?.correctOptionId === o.id;
        return (
          <button
            key={o.id}
            type="button"
            disabled={Boolean(reveal)}
            onClick={() => onChange({ kind: "choice", optionId: o.id })}
            className={cn(
              "flex w-full gap-3 rounded-lg border px-4 py-3 text-left transition-colors",
              !reveal && "hover:bg-muted/60",
              isPicked &&
                !reveal &&
                "border-primary bg-primary/5 ring-1 ring-primary",
              reveal && isCorrect && "border-emerald-600 bg-emerald-500/5",
              reveal &&
                isPicked &&
                !isCorrect &&
                "border-orange-600 bg-orange-500/5",
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded border font-mono text-xs",
                isPicked && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {String.fromCharCode(65 + i)}
            </span>
            <span>
              <span className="block text-[15px]">{o.text}</span>
              {reveal?.optionWhy?.[o.id] && (
                <span className="mt-1 block text-sm text-muted-foreground">
                  {reveal.optionWhy[o.id]}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ── Estimate ──────────────────────────────────────────────────────────────

const KEYS = [
  "C",
  "(",
  ")",
  "÷",
  "7",
  "8",
  "9",
  "×",
  "4",
  "5",
  "6",
  "−",
  "1",
  "2",
  "3",
  "+",
  "0",
  ".",
  "⌫",
  "=",
];

function EstimateBody({ q, draft, reveal, onChange }: BodyProps<"estimate">) {
  const answered =
    reveal?.answer.kind === "estimate" ? reveal.answer.value : undefined;
  const [text, setText] = useState(
    answered !== undefined
      ? String(answered)
      : draft?.kind === "estimate"
        ? String(draft.value)
        : "",
  );
  const [expr, setExpr] = useState("");
  const [result, setResult] = useState<number | null>(null);

  const setValue = (s: string) => {
    setText(s);
    const v = evaluate(s);
    onChange(v === null ? undefined : { kind: "estimate", value: v });
  };

  const press = (k: string) => {
    if (k === "C") {
      setExpr("");
      setResult(null);
    } else if (k === "⌫") setExpr((e) => e.slice(0, -1));
    else if (k === "=") setResult(evaluate(expr));
    else {
      setExpr((e) =>
        result !== null && /[0-9.(]/.test(k)
          ? k
          : result !== null
            ? formatNumber(result).replace(/,/g, "") + k
            : e + k,
      );
      setResult(null);
    }
  };
  const shownValue = result !== null ? formatNumber(result) : expr || "0";

  return (
    <div className="space-y-4">
      <div>
        <label
          className="text-sm text-muted-foreground"
          htmlFor={`est-${q.id}`}
        >
          Your estimate
        </label>
        <div className="mt-1.5 flex items-center gap-3">
          <input
            id={`est-${q.id}`}
            inputMode="decimal"
            disabled={Boolean(reveal)}
            value={text}
            placeholder={q.placeholder}
            onChange={(e) => setValue(e.target.value)}
            className="h-14 w-full max-w-sm rounded-md border-2 border-foreground/70 bg-background px-4 font-mono text-2xl outline-none focus:border-primary disabled:opacity-70"
          />
          <span className="font-mono text-sm text-muted-foreground">
            {q.unit}
          </span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          Within {Math.round(q.tolerance * 100)}% counts
        </p>
      </div>

      {!reveal && (
        <div className="max-w-[260px] space-y-2 rounded-lg border bg-muted/30 p-3">
          <div className="min-h-14 overflow-x-auto rounded border bg-background px-3 py-2 text-right font-mono text-lg">
            {result === null && expr && (
              <div className="text-xs text-muted-foreground">&nbsp;</div>
            )}
            {shownValue}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className={cn(
                  "h-9 rounded border bg-background font-mono text-sm hover:bg-muted",
                  "÷×−+".includes(k) && "bg-primary/10 text-primary",
                  k === "=" &&
                    "bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                {k}
              </button>
            ))}
          </div>
          {q.helpers?.map((h) => (
            <button
              key={h.label}
              type="button"
              onClick={() => press(`${h.op}${h.value}`)}
              className="flex w-full justify-between rounded border border-dashed px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted"
            >
              <span>{h.label}</span>
              <span className="font-mono">
                {h.op} {h.display ?? h.value.toLocaleString("en-US")}
              </span>
            </button>
          ))}
          <Button
            variant="secondary"
            className="w-full"
            disabled={result === null && evaluate(expr) === null}
            onClick={() => {
              const v = result ?? evaluate(expr);
              if (v !== null) setValue(String(Number(v.toPrecision(10))));
            }}
          >
            Use as answer
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Matching ──────────────────────────────────────────────────────────────

/** Stroke/fill per pair, by the left item's position. */
const PAIR_COLORS = [
  "stroke-sky-500 fill-sky-500",
  "stroke-violet-500 fill-violet-500",
  "stroke-amber-500 fill-amber-500",
  "stroke-emerald-500 fill-emerald-500",
  "stroke-rose-500 fill-rose-500",
  "stroke-teal-500 fill-teal-500",
];
const RING_COLORS = [
  "border-sky-500",
  "border-violet-500",
  "border-amber-500",
  "border-emerald-500",
  "border-rose-500",
  "border-teal-500",
];

interface Arrow {
  key: string;
  d: string;
  head: string;
  className: string;
}

function MatchingBody({ q, draft, reveal, onChange }: BodyProps<"matching">) {
  const [work, setWork] = useState<Record<string, string>>(
    draft?.kind === "matching" ? draft.pairs : {},
  );
  const [active, setActive] = useState<string | null>(null);
  const view = reveal?.answer.kind === "matching" ? reveal.answer.pairs : work;

  const wrap = useRef<HTMLDivElement>(null);
  const leftEls = useRef<Record<string, HTMLButtonElement | null>>({});
  const rightEls = useRef<Record<string, HTMLButtonElement | null>>({});
  const [arrows, setArrows] = useState<Arrow[]>([]);

  const indexOfLeft = (id: string) => q.left.findIndex((l) => l.id === id);
  const okOf = (lid: string) =>
    reveal ? reveal.correctPairs?.[lid] === view[lid] : null;

  // Arrows are measured from the rendered boxes, so they follow wrapping text
  // and window resizes.
  const viewKey = JSON.stringify(view);
  useLayoutEffect(() => {
    const box = wrap.current;
    if (!box) return;
    const measure = () => {
      const origin = box.getBoundingClientRect();
      const next: Arrow[] = [];
      for (const [lid, rid] of Object.entries(view)) {
        const a = leftEls.current[lid]?.getBoundingClientRect();
        const b = rightEls.current[rid]?.getBoundingClientRect();
        if (!a || !b) continue;
        const x1 = a.right - origin.left;
        const y1 = a.top + a.height / 2 - origin.top;
        const x2 = b.left - origin.left - 2;
        const y2 = b.top + b.height / 2 - origin.top;
        const bend = Math.max(16, (x2 - x1) / 2);
        const ok = okOf(lid);
        next.push({
          key: lid,
          d: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - 7 - bend},${y2} ${x2 - 7},${y2}`,
          head: `M${x2},${y2} L${x2 - 8},${y2 - 4.5} L${x2 - 8},${y2 + 4.5} Z`,
          className:
            ok === true
              ? "stroke-emerald-600 fill-emerald-600"
              : ok === false
                ? "stroke-orange-600 fill-orange-600"
                : PAIR_COLORS[indexOfLeft(lid) % PAIR_COLORS.length],
        });
      }
      setArrows(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewKey, reveal]);

  function pickRight(rid: string) {
    if (!active || reveal) return;
    const next = { ...work };
    for (const l of Object.keys(next)) if (next[l] === rid) delete next[l];
    next[active] = rid;
    setWork(next);
    setActive(null);
    // A draft is only a full answer: every part matched.
    onChange(
      q.left.every((l) => next[l.id])
        ? { kind: "matching", pairs: next }
        : undefined,
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {reveal
          ? "Your arrows"
          : active
            ? "Now pick its job on the right"
            : "Pick a part on the left, then its job on the right"}
      </p>
      <div
        ref={wrap}
        className="relative grid grid-cols-2 gap-x-14 sm:gap-x-20"
      >
        <svg
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          aria-hidden
        >
          {arrows.map((a) => (
            <g key={a.key} className={a.className}>
              <path d={a.d} fill="none" strokeWidth={2} />
              <path d={a.head} strokeWidth={0} />
            </g>
          ))}
        </svg>
        <div className="space-y-2.5">
          {q.left.map((l, i) => {
            const ok = okOf(l.id);
            return (
              <button
                key={l.id}
                ref={(el) => {
                  leftEls.current[l.id] = el;
                }}
                type="button"
                disabled={Boolean(reveal)}
                onClick={() => setActive(active === l.id ? null : l.id)}
                className={cn(
                  "relative flex min-h-12 w-full items-center rounded-lg border bg-card px-4 py-2.5 text-left",
                  !reveal && "hover:bg-muted/60",
                  view[l.id] && !reveal && RING_COLORS[i % RING_COLORS.length],
                  active === l.id && "border-primary ring-2 ring-primary",
                  ok === true && "border-emerald-600",
                  ok === false && "border-orange-600",
                )}
              >
                {l.text}
              </button>
            );
          })}
        </div>
        <div className="space-y-2.5">
          {q.right.map((r) => (
            <button
              key={r.id}
              ref={(el) => {
                rightEls.current[r.id] = el;
              }}
              type="button"
              disabled={Boolean(reveal) || !active}
              onClick={() => pickRight(r.id)}
              className={cn(
                "relative flex min-h-12 w-full items-center rounded-lg border bg-card px-4 py-2.5 text-left text-sm",
                active &&
                  !reveal &&
                  "border-dashed border-primary/60 hover:bg-primary/5",
              )}
            >
              {r.text}
            </button>
          ))}
        </div>
      </div>
      {reveal && !reveal.correct && reveal.correctPairs && (
        <ul className="space-y-1 pt-1 text-sm text-muted-foreground">
          <li className="font-medium text-foreground">Correct pairs</li>
          {q.left.map((l) => (
            <li key={l.id}>
              <span className="font-medium text-foreground">{l.text}</span> →{" "}
              {q.right.find((r) => r.id === reveal.correctPairs![l.id])?.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
