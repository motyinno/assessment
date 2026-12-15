/**
 * Run-level retry for the HRM calls a sync run depends on.
 *
 * http.ts already retries each request a few times, but with sub-second
 * backoff: fine for a blip, useless when HRM is slow for a minute or two —
 * which is what it does around 03:00, when the nightly sync runs. One request
 * that exhausted those quick retries used to fail the whole ~8 minute run
 * (prod: "org-units failed: timeout", "employees/search failed: timeout").
 *
 * This wraps such a call in a second, slow budget: wait 15s, 30s, 60s between
 * rounds, retry only errors http.ts marked retryable (timeouts, network,
 * 429/5xx), and give up after `attempts` rounds. Shape and 4xx errors fail at
 * once — waiting won't fix them.
 */
import { isHrmError } from "@/lib/hrm/http";
import { withRetry, type BackoffOptions } from "@/lib/hrm/retry";
import { log } from "@/lib/logger";

export interface HrmPatienceOptions extends BackoffOptions {
  /** Total rounds, each of which is a full http.ts retry loop. */
  attempts?: number;
}

const DEFAULTS: Required<HrmPatienceOptions> = {
  attempts: 4,
  baseMs: 15_000,
  jitterMs: 5_000,
  maxMs: 60_000,
};

export function isRetryableHrmFailure(e: unknown): boolean {
  return isHrmError(e) && e.retryable;
}

export async function withHrmPatience<T>(
  what: string,
  fn: () => Promise<T>,
  o?: HrmPatienceOptions
): Promise<T> {
  const opts = { ...DEFAULTS, ...o };
  return withRetry(
    async (attempt) => {
      try {
        return await fn();
      } catch (e) {
        if (attempt < opts.attempts && isRetryableHrmFailure(e)) {
          log.warn("hrm sync: call failed, waiting before another round", {
            what,
            round: attempt,
            of: opts.attempts,
            error: e instanceof Error ? e.message : String(e),
          });
        }
        throw e;
      }
    },
    { ...opts, isRetryable: isRetryableHrmFailure }
  );
}
