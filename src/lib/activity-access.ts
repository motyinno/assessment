import { isSuperAdmin } from "@/lib/roles";

/**
 * Emails allowed to open the Activity page without being super admins, from
 * the comma-separated ACTIVITY_VIEWER_EMAILS runtime env var (case-insensitive).
 * Read on every call, so a change takes effect after an app restart — no
 * rebuild, no re-login.
 */
export function activityViewerEmails(raw = process.env.ACTIVITY_VIEWER_EMAILS): Set<string> {
  return new Set(
    (raw ?? "")
      .split(/[,\s;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );
}

/** Super admins, plus anyone listed in ACTIVITY_VIEWER_EMAILS (any role). */
export function canViewActivity(
  user:
    | { email?: string | null; role?: string | null; isSuperAdmin?: boolean | null }
    | null
    | undefined,
  raw?: string
): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  const email = user.email?.trim().toLowerCase();
  return !!email && activityViewerEmails(raw ?? process.env.ACTIVITY_VIEWER_EMAILS).has(email);
}
