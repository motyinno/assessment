import { describe, expect, it } from "vitest";
import { buildCustomSessions, slugifySessionKey } from "@/lib/assessment-sessions";
import { patchRequestSchema } from "@/lib/schemas";

describe("buildCustomSessions", () => {
  it("orders sessions, trims text and derives unique keys", () => {
    const out = buildCustomSessions([
      { title: " Technical 1 ", description: "  JS core ", durationMin: 60 },
      { title: "Live coding", durationMin: 90 },
      { title: "Live coding", description: "", durationMin: 30 },
    ]);
    expect(out.map((s) => s.order)).toEqual([0, 1, 2]);
    expect(out.map((s) => s.type)).toEqual(["TECHNICAL_1", "LIVE_CODING", "LIVE_CODING_2"]);
    expect(out[0]).toMatchObject({ title: "Technical 1", description: "JS core", status: "NOT_STARTED" });
    expect(out[2].description).toBeNull();
    expect(out[1].durationMin).toBe(90);
  });

  it("falls back to a generic key for titles without letters or digits", () => {
    expect(slugifySessionKey("—")).toBe("SESSION");
  });
});

describe("patchRequestSchema customSessions", () => {
  const base = { status: "APPROVED" as const, assessorIds: ["a"] };

  it("accepts a custom set", () => {
    const r = patchRequestSchema.safeParse({
      ...base,
      customSessions: [{ title: "Session 1", durationMin: 60 }],
    });
    expect(r.success).toBe(true);
  });

  it("rejects an empty set, blank titles and too many sessions", () => {
    expect(patchRequestSchema.safeParse({ ...base, customSessions: [] }).success).toBe(false);
    expect(
      patchRequestSchema.safeParse({ ...base, customSessions: [{ title: "  ", durationMin: 60 }] }).success
    ).toBe(false);
    expect(
      patchRequestSchema.safeParse({
        ...base,
        customSessions: Array.from({ length: 9 }, (_, i) => ({ title: `S${i}`, durationMin: 60 })),
      }).success
    ).toBe(false);
  });
});
