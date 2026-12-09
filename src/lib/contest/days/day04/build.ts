import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const MINUTES = 60;
const SALE = { start: 10, rise: 3, hold: 25, fall: 10 };

const BASE_READS = 1500;
const PEAK_READS = 4000;
const BASE_WRITES = 100;
const PEAK_WRITES = 300;

/** The primary's capacity, in units: a read costs 1, a write costs WRITE_UNITS. */
const PRIMARY_UNITS = 3000;
const WRITE_UNITS = 3;
const PRIMARY_COST = 400;

const REPLICA_READS = 1500;
const REPLICA_COST = 250;
const QUERY_MS = 4;

/** Healthy replicas trail by a fraction of a second. */
const LAG_BASE_S = 0.2;
/** At 9:20 a bulk price update commits on the primary; replaying it puts the replicas this far behind. */
const LAG_SPIKE_S = 20;
const BULK = { start: 20, rise: 1, hold: 4, fall: 5 };

/** After ordering, a customer opens their orders right away, then about every 10 seconds. */
const READ_EVERY_S = 10;

const PAGE_QUERIES = 8;
const APP_MS = 20;

const PAGE_LIMIT_MS = 100;
const BUSY_LIMIT = 0.7;
const BUDGET = 1650;

const PIN = {
  "0": { seconds: 0, label: "Never" },
  "2": { seconds: 2, label: "For 2 seconds" },
  "5": { seconds: 5, label: "For 5 seconds" },
  "15": { seconds: 15, label: "For 15 seconds" },
  "60": { seconds: 60, label: "For a minute" },
  caught: { seconds: NaN, label: "Until a replica has their write" },
  all: { seconds: Infinity, label: "Always" },
} as const;
type PinId = keyof typeof PIN;

const isPin = (v: unknown): v is PinId => typeof v === "string" && v in PIN;

function read(c: BuildChoices) {
  const replicas = Math.max(0, Math.round(Number(c.replicas) || 0));
  const pin: PinId = isPin(c.pin) ? c.pin : "0";
  return { replicas, pin, pinS: PIN[pin].seconds };
}

const lagAt = (t: number) => LAG_BASE_S + LAG_SPIKE_S * pulse(t, BULK.start, BULK.rise, BULK.hold, BULK.fall);

function monthlyCost(c: BuildChoices): number {
  return PRIMARY_COST + read(c).replicas * REPLICA_COST;
}

export const day04Build: BuildDef = {
  title: "Show every order",
  story:
    "At 9:10 the holiday sale opens: page reads climb from 1,500 to 4,000 a second and orders triple. The primary can't serve it all, so reads go to replicas, which usually trail by a fraction of a second. At 9:20 a bulk price update makes them fall far behind. Keep pages fast, and make sure nobody opens their orders and finds the new one missing.",
  startClock: "9:00",
  event: { t: SALE.start, label: "Sale opens" },
  budget: BUDGET,
  knobs: [
    {
      id: "replicas",
      kind: "count",
      label: "Read replicas",
      detail: `${REPLICA_READS.toLocaleString("en-US")} reads/s each · ${money(REPLICA_COST)}/mo`,
      min: 0,
      max: 8,
      default: 0,
    },
    {
      id: "pin",
      kind: "choice",
      label: "After a customer writes, send their reads to the primary",
      default: "0",
      options: (Object.keys(PIN) as PinId[]).map((id) => ({
        id,
        label: PIN[id].label,
        detail:
          id === "0"
            ? "every read may go to a replica"
            : id === "all"
              ? "replicas get nothing"
              : id === "caught"
                ? "compare the replica's replay position with their last write's"
                : `that customer only, for ${PIN[id].seconds} s after their last write`,
      })),
    },
  ],
  series: [
    { id: "page", label: "Page time", unit: "ms", threshold: PAGE_LIMIT_MS, max: 250 },
    { id: "primary", label: "Primary busy", unit: "%", threshold: BUSY_LIMIT * 100, max: 100 },
    { id: "lag", label: "Replica lag", unit: "s", max: 25 },
    { id: "missing", label: "New orders that look missing", unit: "/s", max: 350 },
  ],
  diagram(c) {
    const r = read(c);
    const route =
      r.replicas === 0 || r.pin === "all"
        ? "all reads → primary"
        : r.pin === "0"
          ? "reads → replicas"
          : r.pin === "caught"
            ? "own reads → primary until a replica has them"
            : `own reads → primary for ${r.pinS} s`;
    const nodes = [
      { title: "Customers", subtitle: "order, then check", shape: "pill" as const, edge: "HTTP" },
      { title: "App servers", subtitle: route, edge: "writes" },
      { title: "Primary", subtitle: "every write", shape: "db" as const, edge: r.replicas ? "replicates" : undefined },
    ];
    if (r.replicas) nodes.push({ title: "Replicas", subtitle: `${r.replicas} × ${REPLICA_READS.toLocaleString("en-US")} reads/s`, shape: "db" as const, edge: undefined });
    return nodes;
  },
  monthlyCost,
  simulate(c) {
    const r = read(c);
    const points: SimPoint[] = [];
    let maxPage = 0;
    let maxBusy = 0;
    let maxLag = 0;
    let missingTotal = 0;
    let dropped = 0;

    for (const t of timeline(MINUTES)) {
      const k = pulse(t, SALE.start, SALE.rise, SALE.hold, SALE.fall);
      const reads = BASE_READS + (PEAK_READS - BASE_READS) * k;
      const writes = BASE_WRITES + (PEAK_WRITES - BASE_WRITES) * k;
      const lag = lagAt(t);

      // Reads that follow the customer's own write and fall inside the pin window.
      // "caught" keeps them on the primary exactly as long as the lag; a fixed window, for its length.
      const window = r.pin === "caught" ? lag : r.pinS;
      const pinned =
        r.replicas === 0 || r.pin === "all" ? reads : window === 0 ? 0 : Math.min(reads, writes * (1 + window / READ_EVERY_S));
      const replicaReads = reads - pinned;

      const primary = pool(pinned + writes * WRITE_UNITS, PRIMARY_UNITS, 1, QUERY_MS);
      const replicas = r.replicas ? pool(replicaReads, REPLICA_READS, r.replicas, QUERY_MS) : null;
      dropped += primary.dropped + (replicas?.dropped ?? 0);

      const ms = (p: { latencyMs: number }) => (Number.isFinite(p.latencyMs) ? p.latencyMs : 1000);
      const queryMs = reads ? (pinned * ms(primary) + replicaReads * (replicas ? ms(replicas) : 0)) / reads : 0;
      const page = APP_MS + PAGE_QUERIES * queryMs;
      // The customer's first read after the window: how likely it still lands before the replica has the order.
      const missing =
        !r.replicas || r.pin === "all" || r.pin === "caught" || r.pinS >= lag
          ? 0
          : r.pinS === 0
            ? writes
            : writes * Math.min(1, (lag - r.pinS) / READ_EVERY_S);

      maxPage = Math.max(maxPage, page);
      maxBusy = Math.max(maxBusy, primary.busy);
      if (r.replicas && r.pin !== "all") maxLag = Math.max(maxLag, lag);
      missingTotal += missing;
      points.push({
        t,
        values: {
          page: round(page),
          primary: round(primary.busy * 100, 1),
          lag: r.replicas ? round(lag, 1) : 0,
          missing: round(missing),
        },
      });
    }

    const cost = monthlyCost(c);
    const checks = [
      {
        id: "missing",
        label: "Customers always see the order they just placed",
        pass: missingTotal === 0,
        detail: !r.replicas || r.pin === "all"
          ? "every read goes to the primary"
          : r.pin === "caught"
            ? `replicas lag up to ${round(maxLag, 1)} s; own reads wait for a replica that has the write`
            : `replicas lag up to ${round(maxLag, 1)} s; ${r.pinS ? `own reads stay on the primary for ${r.pinS} s` : "own reads go straight to a replica"}`,
      },
      {
        id: "primary",
        label: `The primary stays under ${BUSY_LIMIT * 100}% busy`,
        pass: maxBusy < BUSY_LIMIT,
        detail: `peak ${round(maxBusy * 100)}%`,
      },
      {
        id: "page",
        label: `Pages load within ${PAGE_LIMIT_MS} ms`,
        pass: maxPage <= PAGE_LIMIT_MS && dropped === 0,
        detail: dropped > 0 ? "some queries were turned away" : `worst minute ${round(maxPage)} ms`,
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
    missing:
      "A replica shows a write only after the lag. Watch the lag chart: a fixed window that covers the usual lag fails when the replicas fall behind, and one long enough for the worst case keeps far too many reads on the primary. Instead of guessing a time, check whether a replica actually has the write.",
    primary:
      "Writes cost the primary three times what a read does. Every read you keep on the primary eats room the writes need: keep only the ones that must see fresh data.",
    page: "A page makes eight queries, and each one slows down as its database gets busy. Give the replicas some headroom.",
    budget: "Replicas cost money. Find how many the peak actually needs once only the right reads stay on the primary.",
  },
  spec: {
    know: [
      `Pages read ${BASE_READS.toLocaleString("en-US")} times a second and customers place ${BASE_WRITES} orders a second. From 9:10 both climb over ${SALE.rise} minutes to ${PEAK_READS.toLocaleString("en-US")} reads and ${PEAK_WRITES} orders, hold ${SALE.hold} minutes, then ease off over ${SALE.fall}.`,
      `The primary takes every write. It has ${PRIMARY_UNITS.toLocaleString("en-US")} units a second: a read costs 1, a write ${WRITE_UNITS}. It costs ${money(PRIMARY_COST)} a month.`,
      `A read replica serves ${REPLICA_READS.toLocaleString("en-US")} reads a second and costs ${money(REPLICA_COST)} a month. Every query takes ${QUERY_MS} ms on an idle database, stays close to that until about 70% busy, then climbs steeply: 3× at 80%, about 8× at 90%.`,
      `Healthy replicas trail the primary by about ${LAG_BASE_S} s. At 9:20 a bulk price update for the sale commits; replaying it puts the replicas up to ${LAG_SPIKE_S} s behind within a minute, for ${BULK.hold} minutes, and they catch up over the next ${BULK.fall}. Real lag spikes come from exactly this kind of thing: big transactions, long queries on a replica, a replica that can't keep up.`,
      `After ordering, a customer opens their orders right away and then about every ${READ_EVERY_S} seconds. Reads in the window after their write go to the primary: 1 plus one per ${READ_EVERY_S} s of window, per order.`,
      `With a window shorter than the lag, the customer's next read after the window reaches a replica that doesn't have the order yet with a chance of (lag − window) ÷ ${READ_EVERY_S} s; with no window, the read right after ordering already does. Any such order counts as missing.`,
      "“Until a replica has their write” remembers the position of each customer's last write in the primary's log and sends their reads to the primary only until a replica has replayed past it (an LSN in Postgres, a GTID in MySQL). Its window is exactly the lag.",
      `A page makes ${PAGE_QUERIES} queries one after another, plus ${APP_MS} ms in the app.`,
      "With no replicas, every read goes to the primary.",
    ],
    pass: [
      "Customers always see the order they just placed",
      `The primary stays under ${BUSY_LIMIT * 100}% busy`,
      `Pages load within ${PAGE_LIMIT_MS} ms`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Designing Data-Intensive Applications, ch. 5: Replication",
        url: "https://dataintensive.net/",
        note: "Replication lag, read-your-writes and monotonic reads, explained with diagrams.",
      },
      {
        title: "PostgreSQL: hot standby",
        url: "https://www.postgresql.org/docs/current/hot-standby.html",
        note: "How read replicas work in practice, and what lag looks like.",
      },
    ],
  },
};
