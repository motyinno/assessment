import { describe, expect, it } from "vitest";
import { evaluate } from "@/lib/contest/calc";
import { normalizeChoices } from "@/lib/contest/choices";
import { dayQuiz, grade, isValidAnswer, reveal, toPublic } from "@/lib/contest/quiz";
import { buildSchedule } from "@/lib/contest/schedule";
import { DAY_CONTENT } from "@/lib/contest/days";
import { day01Build } from "@/lib/contest/days/day01/build";
import type { EstimateQuestion, MatchingQuestion } from "@/lib/contest/types";

describe("calculator", () => {
  it("evaluates with precedence, parentheses and unicode operators", () => {
    expect(evaluate("2+3×4")).toBe(14);
    expect(evaluate("(2+3)×4")).toBe(20);
    expect(evaluate("3500000×365×2.59e6÷1e12")).toBeCloseTo(3308.725, 2);
    expect(evaluate("−5+2")).toBe(-3);
    expect(evaluate("1,000÷4")).toBe(250);
  });
  it("rejects garbage instead of evaluating it", () => {
    expect(evaluate("")).toBeNull();
    expect(evaluate("2+")).toBeNull();
    expect(evaluate("alert(1)")).toBeNull();
    expect(evaluate("1/0")).toBeNull();
  });
});

describe("quiz", () => {
  const quiz = dayQuiz(1);

  it("never sends answers or explanations to the client", () => {
    for (const q of quiz) {
      const json = JSON.stringify(toPublic(q));
      expect(json).not.toContain(q.explanation);
      expect(json).not.toMatch(/"correct"|"answer"|"pairs"|"why"/);
    }
  });

  it("grades estimates within tolerance", () => {
    const q = quiz.find((x) => x.kind === "estimate") as EstimateQuestion;
    expect(grade(q, { kind: "estimate", value: q.answer * 1.1 })).toBe(true);
    expect(grade(q, { kind: "estimate", value: q.answer * 1.2 })).toBe(false);
    expect(reveal(q, { kind: "estimate", value: 1 }, false).expected).toBe(q.answer);
  });

  it("grades matching only when every pair is right, and validates shape", () => {
    const q = quiz.find((x) => x.kind === "matching") as MatchingQuestion;
    expect(grade(q, { kind: "matching", pairs: q.pairs })).toBe(true);
    const [a, b] = q.left.map((l) => l.id);
    const swapped = { ...q.pairs, [a]: q.pairs[b], [b]: q.pairs[a] };
    expect(grade(q, { kind: "matching", pairs: swapped })).toBe(false);
    expect(isValidAnswer(q, { kind: "matching", pairs: { ...q.pairs, [a]: q.pairs[b] } })).toBe(false); // duplicate target
    expect(isValidAnswer(q, { kind: "choice", optionId: "a" })).toBe(false);
  });

  it("every day with content has a quiz with unique question ids", () => {
    for (const day of Object.keys(DAY_CONTENT).map(Number)) {
      const ids = dayQuiz(day).map((q) => q.id);
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

describe("schedule", () => {
  it("opens days on working days only, at 00:00 Minsk", () => {
    const s = buildSchedule("2026-12-15", 10);
    expect(s).toHaveLength(10);
    expect(s[0].opensAt.toISOString()).toBe("2026-12-14T21:00:00.000Z");
    // Tue 15 → Fri 18, then Mon 21 (weekend skipped)
    expect(s[4].opensAt.toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(s[9].opensAt.toISOString().slice(0, 10)).toBe("2026-12-27");
  });
});

describe("day 1 build", () => {
  const run = (thumbs: string, api: number, workers: number) => day01Build.simulate({ thumbs, api, workers });

  it("passes with a queue, a few API servers and workers sized below the peak", () => {
    expect(run("queue", 3, 17).passed).toBe(true);
  });

  it("fails the obvious answers", () => {
    // Resizing inline: slow and expensive, however many servers.
    for (let api = 1; api <= 30; api++) expect(run("inline", api, 0).passed).toBe(false);
    // Workers sized for the full peak blow the budget.
    expect(run("queue", 3, 20).checks.find((c) => c.id === "budget")!.pass).toBe(false);
    // Too few workers: the backlog waits too long.
    expect(run("queue", 3, 14).checks.find((c) => c.id === "delay")!.pass).toBe(false);
    // Two API servers run at 80% at the peak.
    expect(run("queue", 2, 17).checks.find((c) => c.id === "busy")!.pass).toBe(false);
  });

  it("is deterministic", () => {
    expect(run("queue", 3, 16)).toEqual(run("queue", 3, 16));
  });

  it("normalizes choices to the knobs and rejects out-of-range values", () => {
    expect(normalizeChoices(day01Build, {})).toEqual({ thumbs: "inline", api: 4, workers: 0 });
    expect(normalizeChoices(day01Build, { thumbs: "queue", api: 3, workers: 17, extra: 1 })).toEqual({ thumbs: "queue", api: 3, workers: 17 });
    expect(normalizeChoices(day01Build, { thumbs: "magic" })).toBeNull();
    expect(normalizeChoices(day01Build, { api: 99 })).toBeNull();
    expect(normalizeChoices(day01Build, { api: 2.5 })).toBeNull();
  });
});

import { GIFT_SLOTS, GRID, GROUND_ROW, ORNAMENTS, PROMPT_ROW, SCENE, defaultSpot, ornamentDef, priceOf, treeHalfWidth } from "@/lib/contest/ornaments";
import { computeWallet, score } from "@/lib/contest/wallet";

describe("stars and the tree", () => {
  it("balance is earned minus what ornaments cost, per currency", () => {
    const w = computeWallet({ star: 10, gold: 2 }, [
      { cost: 0, currency: "star" },
      { cost: 3, currency: "star" },
      { cost: 1, currency: "gold" },
    ]);
    expect(w.balance).toEqual({ star: 7, gold: 1 });
    expect(w.earned).toEqual({ star: 10, gold: 2 });
  });

  it("ranks by stars earned, a gold star worth three — spending doesn't matter", () => {
    expect(score({ earned: { star: 5, gold: 2 } })).toBe(11);
  });

  it("the first baubles are free, then they cost", () => {
    const bauble = ornamentDef("bauble")!;
    expect([0, 1, 2, 3].map((n) => priceOf(bauble, n))).toEqual([0, 0, 0, bauble.price]);
    expect(priceOf(ornamentDef("snowman")!, 0)).toBe(ornamentDef("snowman")!.price);
  });

  it("fresh ornaments land inside the scene, tree ones on the foliage", () => {
    for (const def of ORNAMENTS) {
      for (let i = 0; i < 40; i++) {
        const p = defaultSpot(def, i);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(1);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(1);
        if (def.place === "tree") {
          const y = p.y * SCENE.h;
          expect(Math.abs(p.x * SCENE.w - SCENE.cx)).toBeLessThanOrEqual(treeHalfWidth(y));
        }
      }
    }
  });

  it("colleagues' presents sit on the ground, inside the window, without overlapping", () => {
    const cells = new Set<string>();
    for (const s of GIFT_SLOTS) {
      expect(s.col).toBeGreaterThanOrEqual(0);
      expect(s.col + 5).toBeLessThanOrEqual(GRID.cols);
      expect(s.row - 1).toBeGreaterThan(GROUND_ROW);
      expect(s.row).toBeLessThan(PROMPT_ROW);
      for (let c = s.col; c < s.col + 5; c++)
        for (const r of [s.row - 1, s.row]) {
          expect(cells.has(`${c},${r}`)).toBe(false);
          cells.add(`${c},${r}`);
        }
    }
  });

  it("every ornament kind is drawable and has a sane price", () => {
    const kinds = new Set(ORNAMENTS.map((o) => o.kind));
    expect(kinds.size).toBe(ORNAMENTS.length);
    for (const o of ORNAMENTS) expect(o.price).toBeGreaterThan(0);
  });
});
