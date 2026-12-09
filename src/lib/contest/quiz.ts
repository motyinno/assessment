/**
 * Quiz registry and grading. Imports the answers, so only server code (API
 * routes, server components) and tests may import this module.
 */
import type { MatchingQuestion, PublicQuestion, Question, QuizAnswer, QuizReveal } from "./types";
import { day01Quiz } from "./days/day01/quiz";
import { day02Quiz } from "./days/day02/quiz";
import { day03Quiz } from "./days/day03/quiz";
import { day04Quiz } from "./days/day04/quiz";
import { day05Quiz } from "./days/day05/quiz";
import { day06Quiz } from "./days/day06/quiz";
import { day07Quiz } from "./days/day07/quiz";
import { day08Quiz } from "./days/day08/quiz";
import { day09Quiz } from "./days/day09/quiz";
import { day10Quiz } from "./days/day10/quiz";

const QUIZZES: Record<number, Question[]> = {
  1: day01Quiz,
  2: day02Quiz,
  3: day03Quiz,
  4: day04Quiz,
  5: day05Quiz,
  6: day06Quiz,
  7: day07Quiz,
  8: day08Quiz,
  9: day09Quiz,
  10: day10Quiz,
};

export const dayQuiz = (day: number): Question[] => QUIZZES[day] ?? [];

export function findQuestion(day: number, questionId: string): Question | null {
  return dayQuiz(day).find((q) => q.id === questionId) ?? null;
}

/** Strip answers and explanations before a question goes to the browser. */
export function toPublic(q: Question): PublicQuestion {
  switch (q.kind) {
    case "choice":
      return { id: q.id, kind: q.kind, prompt: q.prompt, learn: q.learn, options: q.options.map(({ id, text }) => ({ id, text })) };
    case "estimate":
      return {
        id: q.id,
        kind: q.kind,
        prompt: q.prompt,
        learn: q.learn,
        unit: q.unit,
        tolerance: q.tolerance,
        placeholder: q.placeholder,
        helpers: q.helpers,
      };
    case "matching":
      return { id: q.id, kind: q.kind, prompt: q.prompt, learn: q.learn, left: q.left, right: mixRight(q) };
  }
}

/** Whether an answer has the right shape for the question (not whether it's correct). */
export function isValidAnswer(q: Question, a: QuizAnswer): boolean {
  if (a.kind !== q.kind) return false;
  if (q.kind === "choice" && a.kind === "choice") return q.options.some((o) => o.id === a.optionId);
  if (q.kind === "estimate" && a.kind === "estimate") return Number.isFinite(a.value);
  if (q.kind === "matching" && a.kind === "matching") {
    const rightIds = new Set(q.right.map((r) => r.id));
    const used = Object.values(a.pairs);
    return (
      q.left.every((l) => rightIds.has(a.pairs[l.id])) &&
      Object.keys(a.pairs).length === q.left.length &&
      new Set(used).size === used.length
    );
  }
  return false;
}

export function grade(q: Question, a: QuizAnswer): boolean {
  if (q.kind === "choice" && a.kind === "choice") return a.optionId === q.correct;
  if (q.kind === "estimate" && a.kind === "estimate") {
    return Math.abs(a.value - q.answer) <= Math.abs(q.answer) * q.tolerance;
  }
  if (q.kind === "matching" && a.kind === "matching") {
    return q.left.every((l) => a.pairs[l.id] === q.pairs[l.id]);
  }
  return false;
}

export function reveal(q: Question, answer: QuizAnswer, correct: boolean): QuizReveal {
  const base: QuizReveal = { questionId: q.id, correct, answer, explanation: q.explanation };
  switch (q.kind) {
    case "choice":
      return { ...base, correctOptionId: q.correct, optionWhy: Object.fromEntries(q.options.map((o) => [o.id, o.why])) };
    case "estimate":
      return { ...base, expected: q.answer };
    case "matching":
      return { ...base, correctPairs: q.pairs };
  }
}

/**
 * The right column in a stable mixed order, so it never lines up with the
 * left one and gives the answer away — whatever order the author wrote.
 */
function mixRight(q: MatchingQuestion): MatchingQuestion["right"] {
  const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const mixed = [...q.right].sort((a, b) => hash(q.id + a.id) - hash(q.id + b.id));
  const lined = q.left.every((l, i) => q.pairs[l.id] === mixed[i]?.id);
  return lined ? [...mixed.slice(1), mixed[0]] : mixed;
}
