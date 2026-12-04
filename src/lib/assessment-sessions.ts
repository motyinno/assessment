export const SESSION_TYPES = {
  TECHNICAL_1: "TECHNICAL_1",
  TECHNICAL_2: "TECHNICAL_2",
  TECHNICAL_3: "TECHNICAL_3",
  PDP_TECH: "PDP_TECH",
} as const;

export const SESSION_STATUSES = {
  NOT_STARTED: "NOT_STARTED",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  SKIPPED: "SKIPPED",
} as const;

export const ASSESSMENT_TYPES = {
  GENERAL: "GENERAL",
  PDP_CHECK: "PDP_CHECK",
} as const;

export const ASSESSMENT_TYPE_LABELS: Record<string, string> = {
  GENERAL: "General assessment",
  PDP_CHECK: "PDP review",
};

export const SESSION_TYPE_LABELS: Record<string, string> = {
  TECHNICAL_1: "Technical 1",
  TECHNICAL_2: "Technical 2",
  TECHNICAL_3: "Technical 3",
  PDP_TECH: "PDP review",
};

export const SESSION_STATUS_LABELS: Record<string, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  SKIPPED: "Skipped",
};

import { baseGrade } from "./grades";

export interface SessionTemplate {
  type: string;
  title: string | null;
  description?: string | null;
  status: string;
  order: number;
  durationMin: number;
}

/**
 * Hardcoded fallback used when no admin-defined SessionTemplate rows exist for
 * the given (gradeBand, assessmentType). Mirrors the original behaviour:
 * - GENERAL: 2 technical sessions (jun) or 3 (mid/sen).
 * - PDP_CHECK: single 1-hour tech session (PDP_TECH).
 */
export function buildDefaultSessions(
  grade: string,
  assessmentType: string = ASSESSMENT_TYPES.GENERAL
): SessionTemplate[] {
  const mk = (type: string, order: number): SessionTemplate => ({
    type,
    title: SESSION_TYPE_LABELS[type] ?? type,
    status: SESSION_STATUSES.NOT_STARTED,
    order,
    durationMin: 60,
  });

  if (assessmentType === ASSESSMENT_TYPES.PDP_CHECK) {
    return [mk(SESSION_TYPES.PDP_TECH, 0)];
  }

  const sessions: SessionTemplate[] = [
    mk(SESSION_TYPES.TECHNICAL_1, 0),
    mk(SESSION_TYPES.TECHNICAL_2, 1),
  ];

  // Mid and Sen get a 3rd technical session (grade may be "mid-", "mid+", etc.)
  const base = baseGrade(grade);
  if (base === "mid" || base === "sen") {
    sessions.push(mk(SESSION_TYPES.TECHNICAL_3, 2));
  }

  return sessions;
}

/**
 * Build session templates for a given grade, assessment type, and
 * department (the subject's resolved division — see lib/user-division.ts;
 * `null` when unresolvable). Reads the admin-managed SessionTemplate rows for
 * that department + grade band; falls back to {@link buildDefaultSessions}
 * when none are configured (the expected state for every division at
 * launch, and for a subject with no resolvable division).
 */
export async function buildSessionsForGrade(
  grade: string,
  assessmentType: string = ASSESSMENT_TYPES.GENERAL,
  departmentId: string | null = null
): Promise<SessionTemplate[]> {
  // Dynamic import keeps this module client-safe: the label constants above are
  // imported by client components, but Prisma must never reach the browser.
  const { default: prisma } = await import("./prisma");
  const gradeBand = baseGrade(grade);
  const rows = departmentId
    ? await prisma.sessionTemplate.findMany({
        where: {
          departmentId,
          assessmentType: assessmentType as "GENERAL" | "PDP_CHECK",
          gradeBand,
          enabled: true,
        },
        orderBy: { order: "asc" },
      })
    : [];

  if (rows.length === 0) {
    return buildDefaultSessions(grade, assessmentType);
  }

  // Re-sequence order contiguously (0,1,2,…). Templates keep their own `order`
  // for admin sorting, but disabling one must not leave a gap in the generated
  // sessions — otherwise the assessment page numbers them 1, 3, 4 instead of
  // 1, 2, 3 (it renders `session.order + 1`).
  return rows.map((r, idx) => ({
    type: r.key,
    title: r.title,
    description: r.description,
    status: SESSION_STATUSES.NOT_STARTED,
    order: idx,
    durationMin: r.durationMin,
  }));
}

export const GRADE_BANDS = ["jun", "mid", "sen"] as const;
export const TEMPLATE_ASSESSMENT_TYPES = ["GENERAL", "PDP_CHECK"] as const;

/** Upper bound for a custom session count picked on approval. */
export const MAX_CUSTOM_SESSIONS = 8;

/** A session as the approver submits it when building a custom set. */
export interface CustomSessionInput {
  title: string;
  description?: string | null;
  durationMin: number;
}

/** Slugify a title into a session-type key, e.g. "Live coding" -> "LIVE_CODING". */
export function slugifySessionKey(title: string): string {
  return (
    title
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "SESSION"
  );
}

/**
 * Turn an approver's custom session list into session rows. Keys are slugs of
 * the titles, de-duplicated with a numeric suffix (the key is only a label
 * fallback — nothing branches on it).
 */
export function buildCustomSessions(input: CustomSessionInput[]): SessionTemplate[] {
  const used = new Map<string, number>();
  return input.map((s, order) => {
    const base = slugifySessionKey(s.title);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return {
      type: n === 1 ? base : `${base}_${n}`,
      title: s.title.trim(),
      description: s.description?.trim() || null,
      status: SESSION_STATUSES.NOT_STARTED,
      order,
      durationMin: s.durationMin,
    };
  });
}

/**
 * Write the built-in defaults as real SessionTemplate rows for every
 * (assessment type × grade band) of a division that has none yet, so the admin
 * page shows — and lets admins edit — exactly what new assessments get instead
 * of an empty screen. Groups that already have rows are left untouched.
 * Returns the number of rows created.
 */
export async function ensureDefaultSessionTemplates(departmentId: string): Promise<number> {
  const { default: prisma } = await import("./prisma");
  const existing = await prisma.sessionTemplate.groupBy({
    by: ["assessmentType", "gradeBand"],
    where: { departmentId },
  });
  const have = new Set(existing.map((g) => `${g.assessmentType}:${g.gradeBand}`));

  const data: Array<{
    departmentId: string;
    assessmentType: "GENERAL" | "PDP_CHECK";
    gradeBand: string;
    key: string;
    title: string;
    order: number;
    durationMin: number;
  }> = [];
  for (const assessmentType of TEMPLATE_ASSESSMENT_TYPES) {
    for (const gradeBand of GRADE_BANDS) {
      if (have.has(`${assessmentType}:${gradeBand}`)) continue;
      for (const s of buildDefaultSessions(gradeBand, assessmentType)) {
        data.push({
          departmentId,
          assessmentType,
          gradeBand,
          key: s.type,
          title: s.title ?? s.type,
          order: s.order,
          durationMin: s.durationMin,
        });
      }
    }
  }
  if (data.length === 0) return 0;
  const res = await prisma.sessionTemplate.createMany({ data, skipDuplicates: true });
  return res.count;
}
