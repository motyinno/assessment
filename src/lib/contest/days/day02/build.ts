import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const BASE_RPS = 6000;
const PEAK_RPS = 60000;
const SPIKE = { start: 10, rise: 3, hold: 20, fall: 15 };
const MINUTES = 60;
/** Share of the extra traffic that goes to the influencer's one link. */
const HOT_SHARE = 0.3;

const API_MS = 2;

const DB_COST = 400;
const DB_RPS = 10000;
const DB_MS = 6;

const SHARED_GB_COST = 12;
const SHARED_MS = 1;
const LOCAL_HIT = 0.3;

const TTL = {
  "10s": { seconds: 10, keep: 0.75, label: "10 seconds" },
  "60s": { seconds: 60, keep: 0.92, label: "1 minute" },
  "1h": { seconds: 3600, keep: 1, label: "1 hour" },
} as const;
type TtlId = keyof typeof TTL;

const LATENCY_LIMIT_MS = 15;
const BUSY_LIMIT = 0.7;
const FRESH_LIMIT_S = 60;
const BUDGET = 510;

const redirectsAt = (t: number) => BASE_RPS + (PEAK_RPS - BASE_RPS) * pulse(t, SPIKE.start, SPIKE.rise, SPIKE.hold, SPIKE.fall);

/** Share of ordinary (not the viral) link lookups a shared cache of `gb` answers, before TTL. */
export const sharedHit = (gb: number) => Math.min(0.97, 0.5 + 0.12 * Math.log2(gb));

function read(c: BuildChoices) {
  const cache = c.cache === "local" || c.cache === "shared" ? c.cache : "none";
  const ttl: TtlId = c.ttl === "10s" || c.ttl === "60s" ? c.ttl : "1h";
  const gb = cache === "shared" ? Math.max(1, Math.round(Number(c.gb) || 1)) : 0;
  const db = Math.max(1, Math.round(Number(c.db) || 1));
  const guard = c.onEdit === "guard";
  return { cache, ttl, gb, db, guard };
}

function tailHit(c: ReturnType<typeof read>) {
  if (c.cache === "none") return 0;
  const base = c.cache === "shared" ? sharedHit(c.gb) : LOCAL_HIT;
  return base * TTL[c.ttl].keep;
}

function monthlyCost(c: BuildChoices): number {
  const r = read(c);
  return r.db * DB_COST + r.gb * SHARED_GB_COST;
}

export const day02Build: BuildDef = {
  title: "Survive the viral wishlist",
  story:
    "At 9:10 an influencer shares her Sleighbell wishlist and redirects jump tenfold, almost a third of the extra traffic on one link. Keep redirects quick, keep the database calm, make edited links work within a minute, and stay on budget.",
  startClock: "9:00",
  event: { t: SPIKE.start, label: "Wishlist shared" },
  budget: BUDGET,
  knobs: [
    {
      id: "cache",
      kind: "choice",
      label: "Link lookups are cached",
      default: "none",
      options: [
        { id: "none", label: "Not at all", detail: "every redirect reads the database" },
        { id: "local", label: "In each API server's memory", detail: "free, 1 GB per server, can't be cleared from outside" },
        { id: "shared", label: "In a shared cache", detail: `one cache for all servers · ${money(SHARED_GB_COST)}/GB a month` },
      ],
    },
    {
      id: "gb",
      kind: "count",
      label: "Shared cache size, GB",
      detail: `${money(SHARED_GB_COST)}/mo per GB`,
      min: 1,
      max: 32,
      default: 1,
      visible: (c) => c.cache === "shared",
    },
    {
      id: "ttl",
      kind: "choice",
      label: "Cached links expire after",
      default: "1h",
      options: (Object.keys(TTL) as TtlId[]).map((id) => ({
        id,
        label: TTL[id].label,
        detail: id === "10s" ? "fresh, but misses often" : id === "60s" ? "a minute old at most" : "hits the most, stale the longest",
      })),
    },
    {
      id: "onEdit",
      kind: "choice",
      label: "When a link is edited, the shared cache",
      default: "delete",
      options: [
        { id: "delete", label: "Deletes it", detail: "the next miss refills it from a replica" },
        {
          id: "guard",
          label: "Deletes it, and misses read the primary until a replica has the edit",
          detail: "a marker holds the edit's log position",
        },
      ],
    },
    {
      id: "db",
      kind: "count",
      label: "Database read servers",
      detail: `${DB_RPS.toLocaleString("en-US")} lookups/s each · ${money(DB_COST)}/mo`,
      min: 1,
      max: 10,
      default: 3,
    },
  ],
  series: [
    { id: "latency", label: "Redirect time", unit: "ms", threshold: LATENCY_LIMIT_MS, max: 40 },
    { id: "hit", label: "Cache hit rate", unit: "%", max: 100 },
    { id: "busy", label: "Database busy", unit: "%", threshold: BUSY_LIMIT * 100, max: 100 },
  ],
  diagram(c) {
    const r = read(c);
    const head = [
      { title: "Shoppers", subtitle: "open sleigh.link/…", shape: "pill" as const, edge: "GET" },
      { title: "API servers", subtitle: r.cache === "local" ? `cache in memory · ${TTL[r.ttl].label}` : "redirect", edge: r.cache === "shared" ? "lookup" : "miss" },
    ];
    const db = { title: "Database", subtitle: `${r.db} read server${r.db === 1 ? "" : "s"}`, shape: "db" as const };
    if (r.cache === "shared") return [...head, { title: "Shared cache", subtitle: `${r.gb} GB · ${TTL[r.ttl].label}${r.guard ? " · edit marker" : ""}`, edge: "miss" }, db];
    return [...head, db];
  },
  monthlyCost,
  simulate(c) {
    const r = read(c);
    const hit = tailHit(r);
    const cacheMs = r.cache === "shared" ? SHARED_MS : 0;
    const points: SimPoint[] = [];
    let maxLatency = 0;
    let maxBusy = 0;
    let dropped = 0;
    let total = 0;

    for (const t of timeline(MINUTES)) {
      const load = redirectsAt(t);
      const hot = (load - BASE_RPS) * HOT_SHARE;
      const tail = load - hot;
      // The viral link is one key: any cache keeps it.
      const misses = tail * (1 - hit) + (r.cache === "none" ? hot : 0);
      const p = pool(misses, DB_RPS, r.db, DB_MS);
      total += load * 60;
      dropped += p.dropped * 60;
      const missShare = load ? misses / load : 0;
      const latency = API_MS + cacheMs + missShare * (Number.isFinite(p.latencyMs) ? p.latencyMs : 1000);
      maxLatency = Math.max(maxLatency, latency);
      maxBusy = Math.max(maxBusy, p.busy);
      points.push({
        t,
        values: { latency: round(latency, 1), hit: round((1 - missShare) * 100, 1), busy: round(p.busy * 100, 1) },
      });
    }

    // Even a deleted key can be refilled from a replica that hasn't seen the edit yet,
    // and then the old target stays until it expires: the TTL is the worst case for any cache.
    const fresh = r.cache === "none" || (r.cache === "shared" && r.guard) ? 0 : TTL[r.ttl].seconds;
    const cost = monthlyCost(c);
    const checks = [
      {
        id: "latency",
        label: `Redirects answer within ${LATENCY_LIMIT_MS} ms on average`,
        pass: maxLatency <= LATENCY_LIMIT_MS,
        detail: `worst minute ${round(maxLatency, 1)} ms`,
      },
      {
        id: "dropped",
        label: "No redirect fails",
        pass: dropped < 1,
        detail: dropped < 1 ? "none failed" : `${round((dropped / total) * 100, 1)}% failed`,
      },
      {
        id: "busy",
        label: `The database stays under ${BUSY_LIMIT * 100}% busy`,
        pass: maxBusy < BUSY_LIMIT,
        detail: `peak ${round(maxBusy * 100)}%`,
      },
      {
        id: "fresh",
        label: `An edited link works within ${FRESH_LIMIT_S} seconds`,
        pass: fresh <= FRESH_LIMIT_S,
        detail:
          fresh === 0
            ? "right away"
            : `up to ${fresh >= 3600 ? "an hour" : `${fresh} s`} late${r.cache === "shared" ? ": a miss can refill the old target from a lagging replica" : ": memory copies can't be deleted"}`,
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
    latency: "Every miss costs a database round trip, and a busy database answers slower. Fewer misses or more database headroom both help.",
    dropped: "At the peak more lookups reach the database than it can serve. Either send it fewer, or give it more servers.",
    busy: "Look at the hit-rate chart: whatever the cache misses lands on the database.",
    fresh:
      "Deleting the key on edit fixes most cases, but a lookup right after the delete can read a replica that hasn't seen the edit and put the old target back until it expires. Close that gap, or keep the expiry short. Copies in server memory can't be deleted at all.",
    budget: "Database servers are the expensive part. A cache that answers more lookups lets you run fewer of them, and gigabytes are cheap next to a server.",
  },
  spec: {
    know: [
      `Redirects run at ${BASE_RPS.toLocaleString("en-US")} a second. From 9:10 they climb over ${SPIKE.rise} minutes to ${PEAK_RPS.toLocaleString("en-US")} a second, hold for ${SPIKE.hold} minutes, then ease back over ${SPIKE.fall}.`,
      `${HOT_SHARE * 100}% of the extra traffic goes to the influencer's one link. Any cache keeps that link, so it always hits.`,
      `A shared cache answers ${round(sharedHit(1) * 100)}% of the other lookups at 1 GB, about 12 points more each time you double it, up to ${round(sharedHit(32) * 100)}%. It costs ${money(SHARED_GB_COST)} per GB a month and adds ${SHARED_MS} ms.`,
      `A cache in each API server's memory is free but answers only ${LOCAL_HIT * 100}% of the other lookups: each server warms its own copy, so every link misses once per server, and each server's 1 GB holds the same popular links instead of the servers adding up to one bigger cache.`,
      `Expiry changes the hit rate: after 1 hour it's as above, after 1 minute ${TTL["60s"].keep * 100}% of it, after 10 seconds ${TTL["10s"].keep * 100}% of it.`,
      `When a link is edited, the API deletes it from the shared cache. But cache misses read database replicas, which can be a moment behind: a lookup right after the delete may put the old target back, and it then stays until it expires. Copies in server memory can't be deleted at all. So the worst case for an edit is the expiry time, unless misses for a just-edited link read the primary: a marker in the cache holds the edit's position in the primary's log, and misses read the primary until a replica has replayed past it, however long the lag (day 4 uses the same trick). Refills are conditional too (SET NX, or a fill that checks the marker's version), so a slower lookup that read the old row before the edit can't write it back after the delete. The extra primary reads are too few to matter. The race is rare, but at 60,000 redirects a second rare happens every day.`,
      `A database read server handles ${DB_RPS.toLocaleString("en-US")} lookups a second, answers in ${DB_MS} ms when idle and costs ${money(DB_COST)} a month. Response time stays near that until it's about 70% busy, then climbs steeply: 3× at 80%, about 8× at 90%. Past full, lookups fail.`,
      `A redirect takes ${API_MS} ms in the API, plus the cache, plus the database for a miss. The check uses the average over a minute.`,
    ],
    pass: [
      `Redirects answer within ${LATENCY_LIMIT_MS} ms on average`,
      "No redirect fails",
      `The database stays under ${BUSY_LIMIT * 100}% busy`,
      `An edited link works within ${FRESH_LIMIT_S} seconds`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Caching strategies",
        url: "https://docs.aws.amazon.com/whitepapers/latest/database-caching-strategies-using-redis/caching-patterns.html",
        note: "Cache-aside, write-through, and how TTL trades freshness for hits.",
      },
    ],
  },
};
