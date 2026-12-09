-- Fields a human edited in the app; the HRM sync leaves them alone.
ALTER TABLE "User" ADD COLUMN "hrmLockedFields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- A manually picked manager was already protected through managerSetManually.
UPDATE "User"
SET "hrmLockedFields" = array_append("hrmLockedFields", 'managerId')
WHERE "managerSetManually" = true;

-- A role an admin actually changed by hand (latest real change is MANUAL) must
-- not be raised back by the sync's auto-grant. Rows where the role did not
-- change are ignored: the edit dialog used to log one on every save.
UPDATE "User" u
SET "hrmLockedFields" = array_append(u."hrmLockedFields", 'role')
FROM (
  SELECT DISTINCT ON ("userId") "userId", source
  FROM "RoleAuditLog"
  WHERE "previousRole" <> "newRole"
  ORDER BY "userId", "createdAt" DESC
) latest
WHERE latest."userId" = u.id AND latest.source = 'MANUAL';

-- At most one RUNNING sync at a time. Replaces the session-level advisory lock,
-- which leaked: Prisma ran the unlock on a different pooled connection, so the
-- lock stayed held and later runs were skipped as SKIPPED_LOCKED.
-- Close any duplicates first so the index can be built.
UPDATE "HrmSyncRun"
SET status = 'FAILED',
    "finishedAt" = NOW(),
    "failureReason" = 'left RUNNING by an interrupted run, closed by migration 20261209120000'
WHERE status = 'RUNNING'
  AND id <> (SELECT id FROM "HrmSyncRun" WHERE status = 'RUNNING' ORDER BY "startedAt" DESC LIMIT 1);

CREATE UNIQUE INDEX "HrmSyncRun_single_running_key" ON "HrmSyncRun" ((true)) WHERE status = 'RUNNING';
