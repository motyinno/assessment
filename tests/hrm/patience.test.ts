import { describe, expect, it, vi } from "vitest";
import { HrmError } from "@/lib/hrm/http";
import { withHrmPatience } from "@/lib/hrm/patience";

const fast = { baseMs: 0, jitterMs: 0, maxMs: 0 };

function hrmError(retryable: boolean, kind: "timeout" | "shape" = "timeout") {
  return new HrmError({
    kind,
    status: null,
    method: "GET",
    endpoint: "/api/employee-management/api/v1/org-units",
    bodySnippet: "",
    attempts: 3,
    retryable,
  });
}

describe("withHrmPatience", () => {
  it("retries a retryable HRM failure and returns the later success", async () => {
    const fn = vi.fn().mockRejectedValueOnce(hrmError(true)).mockRejectedValueOnce(hrmError(true)).mockResolvedValue("ok");
    await expect(withHrmPatience("org-units", fn, fast)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("gives up after the configured rounds with the last error", async () => {
    const err = hrmError(true);
    const fn = vi.fn().mockRejectedValue(err);
    await expect(withHrmPatience("org-units", fn, { ...fast, attempts: 3 })).rejects.toBe(err);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("fails at once on a non-retryable HRM error", async () => {
    const fn = vi.fn().mockRejectedValue(hrmError(false, "shape"));
    await expect(withHrmPatience("org-units", fn, fast)).rejects.toBeInstanceOf(HrmError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("fails at once on a non-HRM error", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("db down"));
    await expect(withHrmPatience("org-units", fn, fast)).rejects.toThrow("db down");
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
