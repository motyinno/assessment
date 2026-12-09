import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const MINUTES = 40;
const BASE_KPS = 1000;
const PEAK_KPS = 3000;
const SURGE = { start: 10, rise: 5, hold: 20, fall: 5 };

/** Searches sent per keystroke, by debounce delay in ms. */
const DEBOUNCE: Record<string, number> = { "0": 1, "150": 0.5, "300": 0.3 };

const SQL_RPS = 25;
const SQL_MS = 400;

const NODE_RPS = 500;
const NODE_MS = 20;
const NODE_COST = 250;
/** Share of a node's CPU spent making new documents searchable, by refresh interval in seconds. */
const REFRESH: Record<string, number> = { "1": 0.15, "30": 0.03, "300": 0.01 };

const CACHE_HIT = 0.55;
const CACHE_MS = 5;
const CACHE_TTL_S = 45;
const CACHE_COST = 80;

/** From the last keystroke to results on screen: the debounce wait plus the server's answer. */
const LATENCY_LIMIT_MS = 300;
const BUSY_LIMIT = 0.75;
const FRESH_LIMIT_S = 60;
const BUDGET = 850;

const keystrokesAt = (t: number) => BASE_KPS + (PEAK_KPS - BASE_KPS) * pulse(t, SURGE.start, SURGE.rise, SURGE.hold, SURGE.fall);

function read(c: BuildChoices) {
  const search = c.engine === "search";
  const nodes = search ? Math.min(8, Math.max(1, Math.round(Number(c.nodes) || 1))) : 0;
  const debounce = String(c.debounce) in DEBOUNCE ? String(c.debounce) : "0";
  const cache = c.cache === "on";
  const refresh = String(c.refresh) in REFRESH ? String(c.refresh) : "30";
  return { search, nodes, debounce, cache, refresh };
}

function monthlyCost(c: BuildChoices): number {
  const { nodes, cache } = read(c);
  return nodes * NODE_COST + (cache ? CACHE_COST : 0);
}

/** How old a price in the results can be, in seconds. */
function staleness(c: BuildChoices): number {
  const { search, cache, refresh } = read(c);
  return (search ? Number(refresh) : 0) + (cache ? CACHE_TTL_S : 0);
}

export const day07Build: BuildDef = {
  title: "Search as you type",
  story:
    "Last-minute shoppers are typing \"gift for dad\" into the search box, and from 9:10 three times as many of them as usual. Results must be on screen within 300 ms after a shopper stops typing, the search backend needs headroom, and a changed price must show in results within a minute.",
  startClock: "9:00",
  event: { t: SURGE.start, label: "Last-minute rush" },
  budget: BUDGET,
  knobs: [
    {
      id: "engine",
      kind: "choice",
      label: "Search runs on",
      default: "sql",
      options: [
        { id: "sql", label: "The main database", detail: "LIKE '%q%' over 2M rows · no extra cost" },
        { id: "search", label: "A search cluster", detail: `inverted index · ${money(NODE_COST)}/mo per node` },
      ],
    },
    {
      id: "nodes",
      kind: "count",
      label: "Search nodes",
      detail: `${NODE_RPS} searches/s each · ${money(NODE_COST)}/mo`,
      min: 1,
      max: 8,
      default: 1,
      visible: (c) => c.engine === "search",
    },
    {
      id: "refresh",
      kind: "choice",
      label: "Index refresh",
      default: "1",
      options: [
        { id: "1", label: "Every second", detail: "changes searchable almost at once" },
        { id: "30", label: "Every 30 s", detail: "batches changes" },
        { id: "300", label: "Every 5 minutes", detail: "batches changes" },
      ],
    },
    {
      id: "debounce",
      kind: "choice",
      label: "Debounce in the search box",
      default: "0",
      options: [
        { id: "0", label: "None", detail: "a search on every keystroke" },
        { id: "150", label: "150 ms", detail: "search when typing pauses" },
        { id: "300", label: "300 ms", detail: "search when typing pauses longer" },
      ],
    },
    {
      id: "cache",
      kind: "choice",
      label: "Prefix cache",
      default: "off",
      options: [
        { id: "off", label: "None", detail: "every search reaches the backend" },
        { id: "on", label: "Cache popular prefixes", detail: `${CACHE_TTL_S} s TTL · ${money(CACHE_COST)}/mo` },
      ],
    },
  ],
  series: [
    { id: "latency", label: "Results after typing stops", unit: "ms", threshold: LATENCY_LIMIT_MS, max: 800 },
    { id: "busy", label: "Search backend busy", unit: "%", threshold: BUSY_LIMIT * 100, max: 100 },
    { id: "rps", label: "Searches reaching the backend", unit: "/s" },
  ],
  diagram(c) {
    const { search, nodes, debounce, cache, refresh } = read(c);
    return [
      { title: "Search box", subtitle: debounce === "0" ? "every keystroke" : `debounce ${debounce} ms`, shape: "pill", edge: "GET" },
      ...(cache ? [{ title: "Prefix cache", subtitle: `${CACHE_HIT * 100}% hits · ${CACHE_TTL_S} s TTL`, shape: "db" as const, edge: "miss" }] : []),
      search
        ? { title: "Search cluster", subtitle: `${nodes} × ${NODE_RPS}/s · refresh ${refresh === "300" ? "5 min" : `${refresh} s`}`, shape: "db" as const, edge: "sync" }
        : { title: "Main database", subtitle: "LIKE '%q%' over 2M rows", shape: "db" as const },
      ...(search ? [{ title: "Main database", subtitle: "products and prices", shape: "db" as const }] : []),
    ];
  },
  monthlyCost,
  simulate(c) {
    const { search, nodes, debounce, cache, refresh } = read(c);
    const perKey = DEBOUNCE[debounce];
    const nodeRps = NODE_RPS * (1 - REFRESH[refresh]);
    const points: SimPoint[] = [];
    let maxLatency = 0;
    let maxBusy = 0;
    let dropped = 0;

    for (const t of timeline(MINUTES)) {
      const requests = keystrokesAt(t) * perKey;
      const backend = requests * (cache ? 1 - CACHE_HIT : 1);
      const p = search ? pool(backend, nodeRps, nodes, NODE_MS) : pool(backend, SQL_RPS, 1, SQL_MS);
      dropped += p.dropped * 60;
      // The slowest result is a cache miss, shown after the debounce wait.
      const latency = p.served > 0 ? Number(debounce) + p.latencyMs : 0;
      maxLatency = Math.max(maxLatency, latency);
      maxBusy = Math.max(maxBusy, p.busy);
      points.push({
        t,
        values: {
          latency: round(Math.min(latency, 5000)),
          busy: round(p.busy * 100, 1),
          rps: round(backend),
        },
      });
    }

    const cost = monthlyCost(c);
    const stale = staleness(c);
    const checks = [
      {
        id: "latency",
        label: `Results show within ${LATENCY_LIMIT_MS} ms after typing stops`,
        pass: maxLatency <= LATENCY_LIMIT_MS,
        detail: `slowest ${round(maxLatency)} ms`,
      },
      {
        id: "busy",
        label: `The search backend stays under ${BUSY_LIMIT * 100}% busy`,
        pass: maxBusy < BUSY_LIMIT,
        detail: dropped >= 1 ? `full · ${round(dropped).toLocaleString("en-US")} searches turned away` : `peak ${round(maxBusy * 100)}%`,
      },
      {
        id: "fresh",
        label: `A new price shows in results within ${FRESH_LIMIT_S} s`,
        pass: stale <= FRESH_LIMIT_S,
        detail: `up to ${stale >= 120 ? `${round(stale / 60, 1)} min` : `${stale} s`} old`,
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
    latency:
      "Slow even at 9:00, with few shoppers? Either the query itself reads far too much, or the search box waits too long before asking. Slow only in the rush? The backend is too busy.",
    busy: "Too many searches reach the backend. Count how many each shopper sends while typing, and how many have been asked a minute ago by someone else.",
    fresh: "A price change has to be indexed and then any cached result that holds the old price has to expire. Add up both waits.",
    budget: "Something is oversized. Look for the cheapest setup that still passes every other check.",
  },
  spec: {
    know: [
      `Shoppers type ${BASE_KPS.toLocaleString("en-US")} keystrokes a second into the search box. From 9:10 that climbs over 5 minutes to ${PEAK_KPS.toLocaleString("en-US")} a second, holds for 20 minutes and eases back over 5.`,
      `Without debounce every keystroke sends a search. A 150 ms debounce sends ${DEBOUNCE["150"]} searches per keystroke, 300 ms sends ${DEBOUNCE["300"]}. The debounce is also a wait: the search goes out only that long after the last keystroke.`,
      `On the main database, LIKE '%q%' scans all 2 million products: it handles ${SQL_RPS} searches a second and answers in ${SQL_MS} ms when idle. It costs nothing extra.`,
      `A search node handles ${NODE_RPS} searches a second and answers in ${NODE_MS} ms when idle, for ${money(NODE_COST)} a month. Its index also stores word prefixes, so \"gif\" already matches \"gift\". Making changes searchable uses part of its CPU at today's rate of price updates: ${REFRESH["1"] * 100}% when refreshing every second, ${REFRESH["30"] * 100}% every 30 s, ${REFRESH["300"] * 100}% every 5 minutes. A changed price is searchable after one refresh interval.`,
      `The prefix cache answers ${CACHE_HIT * 100}% of searches in ${CACHE_MS} ms and keeps each result for ${CACHE_TTL_S} s, so a cached price can be that much older. It costs ${money(CACHE_COST)} a month. The hit rate is the same with or without debounce — a simplification: debounce skips some short, popular prefixes, so a real hit rate drops a little.`,
      "Response time barely moves at half busy, triples at 80% busy and climbs steeply after that. Past full, extra searches are turned away. Shoppers see results after the debounce wait plus the response time of a search the cache can't answer.",
    ],
    pass: [
      `Results show within ${LATENCY_LIMIT_MS} ms after typing stops`,
      `The search backend stays under ${BUSY_LIMIT * 100}% busy`,
      `A new price shows in results within ${FRESH_LIMIT_S} s`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Near real-time search",
        url: "https://www.elastic.co/guide/en/elasticsearch/reference/current/near-real-time.html",
        note: "What an index refresh is and why it isn't free.",
      },
    ],
  },
};
