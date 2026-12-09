/**
 * Manual overrides of HRM-owned fields.
 *
 * HRM owns a handful of `User` fields (see apply-user.ts and sync.ts) and
 * rewrites them on every nightly run and on every sign-in. Once a human edits
 * one of them in the app, the edit wins: the field's name goes into
 * `User.hrmLockedFields` and both write paths skip it from then on. An admin
 * can hand the field back to HRM, which removes it from the list; the next
 * sync (or that person's next sign-in) then writes HRM's value again.
 *
 * Pure: no Prisma import, so the rule is testable on its own.
 */

/** The fields a human can take over from HRM. */
export const HRM_LOCKABLE_FIELDS = ["name", "grade", "managerId", "role"] as const;

export type HrmLockableField = (typeof HRM_LOCKABLE_FIELDS)[number];

const LOCKABLE = new Set<string>(HRM_LOCKABLE_FIELDS);

export function isHrmLockableField(field: string): field is HrmLockableField {
  return LOCKABLE.has(field);
}

export function isHrmLocked(
  lockedFields: readonly string[] | null | undefined,
  field: HrmLockableField
): boolean {
  return !!lockedFields && lockedFields.includes(field);
}

/**
 * The new list after an edit: `add` gains a lock, `remove` loses one. Keeps
 * the stored order stable and drops anything that isn't a lockable field,
 * so a stale value can't linger in the column.
 */
export function nextHrmLockedFields(
  current: readonly string[] | null | undefined,
  { add = [], remove = [] }: { add?: readonly HrmLockableField[]; remove?: readonly string[] }
): HrmLockableField[] {
  const removed = new Set(remove);
  const result: HrmLockableField[] = [];
  for (const field of [...(current ?? []), ...add]) {
    if (!isHrmLockableField(field) || removed.has(field) || result.includes(field)) continue;
    result.push(field);
  }
  return result;
}
