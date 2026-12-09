import { describe, expect, it } from "vitest";
import { isHrmLocked, isHrmLockableField, nextHrmLockedFields } from "@/lib/hrm/locks";

describe("hrm locks", () => {
  it("knows which fields can be taken over", () => {
    expect(isHrmLockableField("name")).toBe(true);
    expect(isHrmLockableField("managerId")).toBe(true);
    expect(isHrmLockableField("jobTitle")).toBe(false);
  });

  it("isHrmLocked tolerates a missing list", () => {
    expect(isHrmLocked(null, "name")).toBe(false);
    expect(isHrmLocked(undefined, "name")).toBe(false);
    expect(isHrmLocked(["name"], "name")).toBe(true);
  });

  it("adds without duplicates and keeps order", () => {
    expect(nextHrmLockedFields(["managerId"], { add: ["name", "managerId"] })).toEqual(["managerId", "name"]);
  });

  it("removes a field handed back to HRM", () => {
    expect(nextHrmLockedFields(["managerId", "role"], { remove: ["role"] })).toEqual(["managerId"]);
  });

  it("drops values that are not lockable fields", () => {
    expect(nextHrmLockedFields(["bogus", "grade"], {})).toEqual(["grade"]);
  });
});
