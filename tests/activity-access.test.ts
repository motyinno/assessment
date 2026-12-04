import { describe, expect, it } from "vitest";
import { activityViewerEmails, canViewActivity } from "@/lib/activity-access";

describe("canViewActivity", () => {
  const list = " Ivan.Ivanov@innowise.com, petr@innowise.com ;";

  it("parses the env list case-insensitively", () => {
    expect([...activityViewerEmails(list)]).toEqual(["ivan.ivanov@innowise.com", "petr@innowise.com"]);
    expect(activityViewerEmails(undefined).size).toBe(0);
  });

  it("lets super admins and listed emails in, regardless of role", () => {
    expect(canViewActivity({ email: "x@innowise.com", role: "ADMIN", isSuperAdmin: true }, "")).toBe(true);
    expect(canViewActivity({ email: "ivan.ivanov@INNOWISE.com", role: "USER" }, list)).toBe(true);
  });

  it("keeps everyone else out", () => {
    expect(canViewActivity({ email: "other@innowise.com", role: "ADMIN" }, list)).toBe(false);
    expect(canViewActivity({ email: "x@innowise.com", role: "USER", isSuperAdmin: true }, list)).toBe(false);
    expect(canViewActivity(null, list)).toBe(false);
  });
});
