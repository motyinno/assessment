import type { BuildChoices, BuildDef } from "./types";

/** Choices limited to the build's knobs and their allowed values, defaults filled in. */
export function normalizeChoices(build: BuildDef, raw: Record<string, unknown>): BuildChoices | null {
  const out: BuildChoices = {};
  for (const k of build.knobs) {
    const v = raw[k.id] ?? k.default;
    if (k.kind === "choice") {
      if (typeof v !== "string" || !k.options.some((o) => o.id === v)) return null;
      out[k.id] = v;
    } else {
      const n = Number(v);
      if (!Number.isInteger(n) || n < k.min || n > k.max) return null;
      out[k.id] = n;
    }
  }
  return out;
}
