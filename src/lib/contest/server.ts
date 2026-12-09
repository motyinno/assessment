/**
 * Server side of the contest: a user's progress on a day, recording quiz
 * answers (first answer is final) and build runs (re-simulated here, so a pass
 * can't be faked from the browser).
 */
import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { dayContent } from "./days";
import { dayQuiz, findQuestion, grade, isValidAnswer, reveal, toPublic } from "./quiz";
import { CONTEST_ID, TOTAL_DAYS, contestSchedule, isDayOpen } from "./schedule";
import { normalizeChoices } from "./choices";
import type { BuildChoices, BuildPreview, BuildView, PublicQuestion, QuizAnswer, QuizReveal, SimResult } from "./types";

export interface DayProgress {
  day: number;
  opensAt: string;
  open: boolean;
  hasContent: boolean;
  title: string | null;
  questions: number;
  answered: number;
  correct: number;
  buildPassed: boolean;
}

/** One row per calendar slot, for the contest home page. */
export async function loadCalendar(userId: string, now = new Date()): Promise<DayProgress[]> {
  const [answers, builds] = await Promise.all([
    prisma.contestQuizAnswer.findMany({ where: { userId, contest: CONTEST_ID }, select: { day: true, correct: true } }),
    prisma.contestBuildResult.findMany({ where: { userId, contest: CONTEST_ID }, select: { day: true, passedAt: true } }),
  ]);
  return contestSchedule().map((slot) => {
    const content = dayContent(slot.day);
    const mine = answers.filter((a) => a.day === slot.day);
    return {
      day: slot.day,
      opensAt: slot.opensAt.toISOString(),
      open: Boolean(content) && isDayOpen(slot.day, now),
      hasContent: Boolean(content),
      title: content && isDayOpen(slot.day, now) ? content.meta.title : null,
      questions: dayQuiz(slot.day).length,
      answered: mine.length,
      correct: mine.filter((a) => a.correct).length,
      buildPassed: builds.some((b) => b.day === slot.day && b.passedAt),
    };
  });
}

export interface DayState {
  questions: PublicQuestion[];
  reveals: Record<string, QuizReveal>;
  quizDone: boolean;
  build: { runs: number; passedAt: string | null; lastChoices: BuildChoices | null };
}

export async function loadDayState(userId: string, day: number): Promise<DayState> {
  const quiz = dayQuiz(day);
  const [answers, build] = await Promise.all([
    prisma.contestQuizAnswer.findMany({ where: { userId, contest: CONTEST_ID, day } }),
    prisma.contestBuildResult.findUnique({ where: { userId_contest_day: { userId, contest: CONTEST_ID, day } } }),
  ]);
  const reveals: Record<string, QuizReveal> = {};
  for (const a of answers) {
    const q = quiz.find((x) => x.id === a.questionId);
    if (q) reveals[q.id] = reveal(q, a.answer as unknown as QuizAnswer, a.correct);
  }
  return {
    questions: quiz.map(toPublic),
    reveals,
    quizDone: quiz.length > 0 && quiz.every((q) => reveals[q.id]),
    build: {
      runs: build?.runs ?? 0,
      passedAt: build?.passedAt?.toISOString() ?? null,
      lastChoices: (build?.lastChoices as BuildChoices | null) ?? null,
    },
  };
}

export type DayGate = { ok: true } | { ok: false; status: 404 | 403; message: string };

export function checkDay(day: number): DayGate {
  if (!Number.isInteger(day) || day < 1 || day > TOTAL_DAYS || !dayContent(day)) {
    return { ok: false, status: 404, message: "No such day" };
  }
  if (!isDayOpen(day)) return { ok: false, status: 403, message: "This day hasn't opened yet" };
  return { ok: true };
}

// ── Build, as the browser sees it ───────────────────────────────────────────

/** The build's data, picked field by field so no function reaches the browser. */
export function buildView(day: number): BuildView {
  const b = dayContent(day)!.build;
  return {
    title: b.title,
    story: b.story,
    startClock: b.startClock,
    event: b.event,
    series: b.series,
    budget: b.budget,
    hints: b.hints,
    spec: b.spec,
    knobs: b.knobs.map((k) =>
      k.kind === "choice"
        ? k
        : { id: k.id, kind: k.kind, label: k.label, detail: k.detail, min: k.min, max: k.max, default: k.default }
    ),
  };
}

export function previewBuild(day: number, raw: Record<string, unknown>): BuildPreview | null {
  const build = dayContent(day)!.build;
  const choices = normalizeChoices(build, raw);
  if (!choices) return null;
  return {
    monthlyCost: build.monthlyCost(choices),
    diagram: build.diagram(choices),
    hidden: build.knobs.filter((k) => k.kind === "count" && k.visible && !k.visible(choices)).map((k) => k.id),
  };
}

export type AnswerOutcome =
  | { ok: true; reveal: QuizReveal; alreadyAnswered: boolean }
  | { ok: false; status: 400 | 404; message: string };

/** Grade and store the first answer; a repeat returns the stored one unchanged. */
export async function answerQuestion(userId: string, day: number, questionId: string, answer: QuizAnswer): Promise<AnswerOutcome> {
  const q = findQuestion(day, questionId);
  if (!q) return { ok: false, status: 404, message: "No such question" };
  if (!isValidAnswer(q, answer)) return { ok: false, status: 400, message: "Answer doesn't fit the question" };

  const key = { userId_contest_day_questionId: { userId, contest: CONTEST_ID, day, questionId } };
  const existing = await prisma.contestQuizAnswer.findUnique({ where: key });
  if (existing) {
    return { ok: true, alreadyAnswered: true, reveal: reveal(q, existing.answer as unknown as QuizAnswer, existing.correct) };
  }
  const correct = grade(q, answer);
  try {
    await prisma.contestQuizAnswer.create({
      data: { userId, contest: CONTEST_ID, day, questionId, answer: answer as unknown as Prisma.InputJsonValue, correct },
    });
  } catch (e) {
    // Two tabs answering at once: the other one won, and its answer stands.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const won = await prisma.contestQuizAnswer.findUniqueOrThrow({ where: key });
      return { ok: true, alreadyAnswered: true, reveal: reveal(q, won.answer as unknown as QuizAnswer, won.correct) };
    }
    throw e;
  }
  return { ok: true, alreadyAnswered: false, reveal: reveal(q, answer, correct) };
}

export type BuildOutcome =
  | { ok: true; result: SimResult; passedAt: string | null; firstPass: boolean }
  | { ok: false; status: 400 | 403; message: string };

export async function runBuild(userId: string, day: number, raw: Record<string, unknown>): Promise<BuildOutcome> {
  const content = dayContent(day)!;
  const quiz = dayQuiz(day);
  const answered = await prisma.contestQuizAnswer.count({ where: { userId, contest: CONTEST_ID, day } });
  if (answered < quiz.length) return { ok: false, status: 403, message: "Finish the quiz first" };

  const choices = normalizeChoices(content.build, raw);
  if (!choices) return { ok: false, status: 400, message: "Invalid choices" };
  const result = content.build.simulate(choices);

  const key = { userId_contest_day: { userId, contest: CONTEST_ID, day } };
  const json = choices as Prisma.InputJsonValue;
  const row = await prisma.contestBuildResult.upsert({
    where: key,
    create: { userId, contest: CONTEST_ID, day, runs: 1, lastChoices: json },
    update: { runs: { increment: 1 }, lastChoices: json },
  });
  let passedAt = row.passedAt;
  let firstPass = false;
  if (result.passed && !passedAt) {
    // Conditional update: only the first passing run sets the timestamp.
    const now = new Date();
    const { count } = await prisma.contestBuildResult.updateMany({
      where: { id: row.id, passedAt: null },
      data: { passedAt: now, passedChoices: json },
    });
    firstPass = count === 1;
    passedAt = firstPass ? now : (await prisma.contestBuildResult.findUnique({ where: { id: row.id } }))?.passedAt ?? now;
  }
  return { ok: true, result, passedAt: passedAt?.toISOString() ?? null, firstPass };
}
