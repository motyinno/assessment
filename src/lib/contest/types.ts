/**
 * Advent contest content model. A day is a system-design problem in two parts:
 * a quiz (one star per question answered right on the first try) and a build
 * (a small simulator: pick options, replay a load scenario, pass every check).
 *
 * Client-safe types only. Correct answers live in each day's quiz module,
 * which only server code imports; the client gets PublicQuestion.
 */

/** Right-hand "design doc" panel, shown next to every quiz question. */
export interface DesignDoc {
  intro: string;
  /** Boxes left to right with labelled arrows between them. */
  diagram: DiagramNode[];
  bullets: string[];
  facts: Array<{ label: string; value: string }>;
}

export interface DiagramNode {
  title: string;
  subtitle?: string;
  shape?: "pill" | "box" | "db" | "queue";
  /** Label of the arrow from this node to the next one. */
  edge?: string;
}

// ── Quiz ──────────────────────────────────────────────────────────────────

interface QuestionBase {
  id: string;
  prompt: string;
  /** Shown after answering, right or wrong. */
  explanation: string;
  learn?: { title: string; url: string };
}

export interface ChoiceQuestion extends QuestionBase {
  kind: "choice";
  options: Array<{ id: string; text: string; /** Why this option is right or wrong. */ why: string }>;
  correct: string;
}

export interface EstimateQuestion extends QuestionBase {
  kind: "estimate";
  unit: string;
  answer: number;
  /** Relative tolerance, 0.15 = within 15%. */
  tolerance: number;
  placeholder?: string;
  /** Calculator shortcut buttons, e.g. { label: "days → seconds", op: "×", value: 86400 }. */
  helpers?: Array<{ label: string; op: "×" | "÷"; value: number; display?: string }>;
}

export interface MatchingQuestion extends QuestionBase {
  kind: "matching";
  left: Array<{ id: string; text: string }>;
  right: Array<{ id: string; text: string }>;
  /** left id → right id */
  pairs: Record<string, string>;
}

export type Question = ChoiceQuestion | EstimateQuestion | MatchingQuestion;

/** A question as the client sees it before answering: no correct answer, no explanations. */
export type PublicQuestion =
  | (Omit<ChoiceQuestion, "correct" | "explanation" | "options"> & { options: Array<{ id: string; text: string }> })
  | Omit<EstimateQuestion, "answer" | "tolerance" | "explanation"> & { tolerance: number }
  | Omit<MatchingQuestion, "pairs" | "explanation">;

export type QuizAnswer =
  | { kind: "choice"; optionId: string }
  | { kind: "estimate"; value: number }
  | { kind: "matching"; pairs: Record<string, string> };

/** What the server reveals once a question is answered. */
export interface QuizReveal {
  questionId: string;
  correct: boolean;
  answer: QuizAnswer;
  explanation: string;
  /** Choice: the correct option id plus every option's "why". */
  correctOptionId?: string;
  optionWhy?: Record<string, string>;
  /** Estimate: the expected value. */
  expected?: number;
  /** Matching: the correct pairs. */
  correctPairs?: Record<string, string>;
}

// ── Build ─────────────────────────────────────────────────────────────────

export type KnobDef =
  | {
      id: string;
      kind: "choice";
      label: string;
      options: Array<{ id: string; label: string; detail: string }>;
      default: string;
    }
  | {
      id: string;
      kind: "count";
      label: string;
      detail: string;
      min: number;
      max: number;
      default: number;
      /** Hide the knob when it doesn't apply to the other choices. */
      visible?: (c: BuildChoices) => boolean;
    };

export type BuildChoices = Record<string, string | number>;

export interface SeriesDef {
  id: string;
  label: string;
  unit: string;
  /** Pass line drawn on the chart. */
  threshold?: number;
  /** Fixed y-axis top; otherwise derived from the data. */
  max?: number;
}

export interface SimPoint {
  /** Minutes from the start of the scenario. */
  t: number;
  values: Record<string, number>;
}

export interface CheckResult {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface SimResult {
  points: SimPoint[];
  checks: CheckResult[];
  monthlyCost: number;
  passed: boolean;
}

export interface BuildDef {
  title: string;
  story: string;
  /** Wall-clock label of minute 0, e.g. "9:00". */
  startClock: string;
  /** Minute marker drawn on every chart (e.g. when the spike starts). */
  event?: { t: number; label: string };
  knobs: KnobDef[];
  series: SeriesDef[];
  budget: number;
  /** Boxes of the pipeline for the current choices. */
  diagram: (c: BuildChoices) => DiagramNode[];
  monthlyCost: (c: BuildChoices) => number;
  simulate: (c: BuildChoices) => SimResult;
  /** Nudge shown under a failed check, by check id. Points at the cause, not the answer. */
  hints?: Record<string, string>;
  /** "Everything the test checks is here." */
  spec: { know: string[]; pass: string[]; links?: Array<{ title: string; url: string; note: string }> };
}

/**
 * What the browser gets of a build: data only, no code. Diagram, cost and
 * which knobs apply come from the server (BuildPreview), so a day's model
 * never ships in the JS bundle before the day opens.
 */
export type KnobView = Exclude<KnobDef, { kind: "count" }> | Omit<Extract<KnobDef, { kind: "count" }>, "visible">;
export type BuildView = Omit<BuildDef, "knobs" | "diagram" | "monthlyCost" | "simulate"> & { knobs: KnobView[] };

export interface BuildPreview {
  monthlyCost: number;
  diagram: DiagramNode[];
  /** Knobs that don't apply to these choices. */
  hidden: string[];
}

/** A teammate's message that opens the day — the season's storyline (see story.ts). */
export interface DayStory {
  /** A key of STORY.cast. */
  from: "nika" | "tom" | "mila" | "gus";
  /** Two to four sentences, in the sender's voice. */
  message: string;
}

export interface DayMeta {
  day: number;
  title: string;
  brief: string;
  story: DayStory;
  doc: DesignDoc;
}
