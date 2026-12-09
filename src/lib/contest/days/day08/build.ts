import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const PAGES_RPS = 1500;
const BASE_MS = 80;
/** Healthy recommendations: most answer fast, some slowly, a few stall on a GC pause. */
const RECS_HEALTHY = [
  { share: 0.84, ms: 60 },
  { share: 0.13, ms: 250 },
  { share: 0.03, ms: 1500 },
];
const HANG_MS = 30_000;
const OUTAGE = { start: 20, end: 45 };
const MINUTES = 60;
const FALLBACK_MS = 5;
const PROBE_S = 30;

const THREADS = 200;
const SERVER_COST = 180;
const CACHE_COST = 40;

const PAGE_LIMIT_MS = 400;
const SLOW_SHARE_LIMIT = 0.01;
const BUSY_LIMIT = 0.8;
const FILLED_LIMIT = 0.99;
const PERSONAL_LIMIT = 0.9;
const BUDGET = 600;
const CHART_CAP_MS = 2000;

const TIMEOUTS: Record<string, number> = { none: Infinity, "2000": 2000, "300": 300, "100": 100 };

function read(c: BuildChoices) {
  const timeout = TIMEOUTS[String(c.timeout)] ?? Infinity;
  const breaker = c.breaker === "on";
  const cached = c.fallback === "cached";
  const servers = Math.max(1, Math.round(Number(c.servers) || 1));
  return { timeout, breaker, cached, servers };
}

function monthlyCost(c: BuildChoices): number {
  const { cached, servers } = read(c);
  return servers * SERVER_COST + (cached ? CACHE_COST : 0);
}

/** What one minute of product pages looks like: shares of pages and how long each kind holds a thread. */
function minute(t: number, timeout: number, breaker: boolean, cached: boolean) {
  const down = t >= OUTAGE.start && t < OUTAGE.end;
  // A hung call never answers and never errors. A breaker only opens on failures, and without a
  // timeout on the call no failure ever happens: the server's own 30 s request timeout kills the page instead.
  const canTrip = breaker && Number.isFinite(timeout);
  // Open for the whole outage; after recovery the next trial call (within 30 s) closes it.
  const skipped = canTrip ? (down ? 1 : t === OUTAGE.end ? PROBE_S / 60 : 0) : 0;
  const called = 1 - skipped;

  // Kinds of page: [share, recs ms, personal recs shown?]
  const kinds: Array<{ share: number; ms: number; personal: boolean; failed: boolean }> = [];
  if (skipped > 0) kinds.push({ share: skipped, ms: 0, personal: false, failed: true });
  if (down) {
    const waited = Math.min(timeout, HANG_MS);
    kinds.push({ share: called, ms: waited, personal: false, failed: true });
  } else {
    for (const r of RECS_HEALTHY) {
      kinds.push({ share: called * r.share, ms: Math.min(r.ms, timeout), personal: r.ms <= timeout, failed: r.ms > timeout });
    }
  }
  const pages = kinds.map((k) => ({
    ...k,
    pageMs: BASE_MS + k.ms + (k.failed && cached ? FALLBACK_MS : 0),
    filled: k.personal || (k.failed && cached),
  }));
  return { down, pages };
}

export const day08Build: BuildDef = {
  title: "Keep product pages up",
  story:
    "It's 9:00 on the last big shopping day before Christmas and every product page calls the recommendations service. At 9:20 that service starts hanging: calls never answer, until it comes back at 9:45. Keep pages fast and never empty, without buying your way out.",
  startClock: "9:00",
  event: { t: OUTAGE.start, label: "Recommendations hang" },
  budget: BUDGET,
  knobs: [
    {
      id: "timeout",
      kind: "choice",
      label: "Timeout on the recommendations call",
      default: "none",
      options: [
        { id: "none", label: "None", detail: "wait as long as it takes" },
        { id: "2000", label: "2 s", detail: "give up after 2 seconds" },
        { id: "300", label: "300 ms", detail: "just above the slow healthy answers" },
        { id: "100", label: "100 ms", detail: "give up quickly" },
      ],
    },
    {
      id: "breaker",
      kind: "choice",
      label: "Circuit breaker",
      default: "off",
      options: [
        { id: "off", label: "Off", detail: "call recommendations on every page" },
        { id: "on", label: "On", detail: "stop calling while most calls fail · free" },
      ],
    },
    {
      id: "fallback",
      kind: "choice",
      label: "When recommendations don't answer",
      default: "empty",
      options: [
        { id: "empty", label: "Hide the block", detail: "the page shows no recommendations" },
        { id: "cached", label: "Show cached bestsellers", detail: `from a small cache · ${money(CACHE_COST)}/mo` },
      ],
    },
    {
      id: "servers",
      kind: "count",
      label: "Product page servers",
      detail: `${THREADS} threads each · ${money(SERVER_COST)}/mo`,
      min: 1,
      max: 20,
      default: 2,
    },
  ],
  series: [
    { id: "page", label: "Product page time (slowest pages)", unit: "ms", threshold: PAGE_LIMIT_MS, max: CHART_CAP_MS },
    { id: "busy", label: "Threads in use", unit: "%", threshold: BUSY_LIMIT * 100, max: 100 },
    { id: "filled", label: "Pages with a recommendations block", unit: "%", threshold: FILLED_LIMIT * 100, max: 100 },
  ],
  diagram(c) {
    const { timeout, breaker, cached, servers } = read(c);
    const call = Number.isFinite(timeout) ? `timeout ${timeout >= 1000 ? `${timeout / 1000} s` : `${timeout} ms`}` : "no timeout";
    return [
      { title: "Shoppers", subtitle: "open a product", shape: "pill", edge: "GET" },
      { title: "Product pages", subtitle: `${servers} × ${THREADS} threads`, edge: breaker ? `${call} · breaker` : call },
      { title: "Recommendations", subtitle: "people also gifted", edge: cached ? "or" : undefined },
      ...(cached ? [{ title: "Bestsellers cache", subtitle: "fallback", shape: "db" as const }] : []),
    ];
  },
  monthlyCost,
  simulate(c) {
    const { timeout, breaker, cached, servers } = read(c);
    const capacity = servers * THREADS;
    const points: SimPoint[] = [];
    let total = 0;
    let dropped = 0;
    let slow = 0;
    let filled = 0;
    let healthyPages = 0;
    let personal = 0;
    let maxBusy = 0;

    for (const t of timeline(MINUTES)) {
      const { down, pages } = minute(t, timeout, breaker, cached);
      // Little's law: threads in use = pages a second × seconds each page holds a thread.
      const meanMs = pages.reduce((s, p) => s + p.share * p.pageMs, 0);
      const inUse = (PAGES_RPS * meanMs) / 1000;
      const servedShare = inUse > capacity ? capacity / inUse : 1;
      const busy = Math.min(1, inUse / capacity);
      const n = PAGES_RPS * 60;
      total += n;
      dropped += n * (1 - servedShare);
      for (const p of pages) {
        const served = n * p.share * servedShare;
        if (p.pageMs > PAGE_LIMIT_MS) slow += served;
        if (p.filled) filled += served;
        if (!down) {
          healthyPages += n * p.share;
          if (p.personal) personal += n * p.share;
        }
      }
      maxBusy = Math.max(maxBusy, busy);
      const slowest = Math.max(...pages.filter((p) => p.share > 0.005).map((p) => p.pageMs));
      const filledShare = pages.reduce((s, p) => s + (p.filled ? p.share : 0), 0) * servedShare;
      points.push({
        t,
        values: {
          page: round(Math.min(slowest, CHART_CAP_MS)),
          busy: round(busy * 100, 1),
          filled: round(filledShare * 100, 1),
        },
      });
    }

    const cost = monthlyCost(c);
    const slowShare = total ? (slow + dropped) / total : 0;
    const filledShare = total ? filled / total : 0;
    const personalShare = healthyPages ? personal / healthyPages : 0;
    const checks = [
      {
        id: "dropped",
        label: "No product page fails",
        pass: dropped < 1,
        detail: dropped < 1 ? "none failed" : `${round((dropped / total) * 100, 1)}% failed — out of threads`,
      },
      {
        id: "page",
        label: `99% of pages load within ${PAGE_LIMIT_MS} ms`,
        pass: slowShare <= SLOW_SHARE_LIMIT,
        detail: `${round(slowShare * 100, 1)}% slower or failed`,
      },
      {
        id: "busy",
        label: `Threads stay under ${BUSY_LIMIT * 100}% in use`,
        pass: maxBusy < BUSY_LIMIT,
        detail: `peak ${round(maxBusy * 100)}%`,
      },
      {
        id: "filled",
        label: `${FILLED_LIMIT * 100}% of pages show a recommendations block`,
        pass: filledShare >= FILLED_LIMIT,
        detail: `${round(filledShare * 100, 1)}% did`,
      },
      {
        id: "personal",
        label: `While recommendations are healthy, ${PERSONAL_LIMIT * 100}% of pages get personal ones`,
        pass: personalShare >= PERSONAL_LIMIT,
        detail: `${round(personalShare * 100, 1)}% did`,
      },
      {
        id: "budget",
        label: `Stays within ${money(BUDGET)} a month`,
        pass: cost <= BUDGET,
        detail: `${money(cost)} a month`,
      },
    ];
    return { points, checks, monthlyCost: cost, passed: checks.every((x) => x.pass) };
  },
  hints: {
    dropped:
      "Every page holds a thread until recommendations answer. Pages a second × seconds each = threads in use. When that tops the pool, pages fail.",
    page: "Pages wait for recommendations. Even on a good day 3% of calls stall for 1.5 s — bound the wait just above the slowest answer worth having, and stop calling a service you know is down.",
    busy: "Threads pile up while pages wait. Make the wait shorter, or skip it entirely while the service is down.",
    filled: "When recommendations don't answer, the block disappears. Is there something reasonable to show instead?",
    personal: "13% of healthy recommendations take 250 ms. Cut them off too early and you throw away good answers.",
    budget: "More servers only buys time while threads pile up. Look for a way to stop waiting instead.",
  },
  spec: {
    know: [
      `Product pages come in at ${PAGES_RPS} a second all morning. Each one does ${BASE_MS} ms of its own work and then waits for recommendations, holding one thread the whole time.`,
      `Healthy recommendations answer in ${RECS_HEALTHY[0].ms} ms for ${RECS_HEALTHY[0].share * 100}% of calls and ${RECS_HEALTHY[1].ms} ms for ${RECS_HEALTHY[1].share * 100}%; the other ${RECS_HEALTHY[2].share * 100}% stall for ${RECS_HEALTHY[2].ms / 1000} s on a GC pause.`,
      `From 9:20 to 9:45 every recommendations call hangs: the connection stays open and no answer or error ever comes back.`,
      `A timeout ends the wait and counts as a failed call. With no timeout nothing ever fails: the page holds its thread until the server's own request timeout kills the handler at ${HANG_MS / 1000} s, which frees the thread but is not an error from recommendations, so the breaker sees none.`,
      `The circuit breaker opens within a second once most calls fail and then skips recommendations (the sub-second pile-up before it trips is ignored). Every ${PROBE_S} s it lets one trial call through and closes when that call succeeds.`,
      `A skipped or failed call shows cached bestsellers if you have the fallback (${FALLBACK_MS} ms, ${money(CACHE_COST)} a month), or no block at all.`,
      `A server has ${THREADS} threads and costs ${money(SERVER_COST)} a month. Threads in use = pages a second × seconds each page holds a thread, averaged over each minute. Pages beyond the pool fail.`,
    ],
    pass: [
      "No product page fails",
      `99% of pages load within ${PAGE_LIMIT_MS} ms`,
      `Threads stay under ${BUSY_LIMIT * 100}% in use`,
      `${FILLED_LIMIT * 100}% of pages show a recommendations block`,
      `While recommendations are healthy, ${PERSONAL_LIMIT * 100}% of pages get personal ones`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Circuit breaker pattern",
        url: "https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker",
        note: "Why you stop calling a service that keeps failing, and how it recovers.",
      },
      {
        title: "Little's law",
        url: "https://en.wikipedia.org/wiki/Little%27s_law",
        note: "Items in a system = arrival rate × time each spends there.",
      },
    ],
  },
};
