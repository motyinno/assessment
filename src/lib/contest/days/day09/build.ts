import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const BASE_RPS = 2000;
const PEAK_RPS = 20_000;
const SPIKE = { start: 10, rise: 2, hold: 30, fall: 10 };
const MINUTES = 60;
const APP_SERVERS = 10;

const ROW_LOCK_MS = 2;
const ROW_RPS = 1000 / ROW_LOCK_MS;

const DBS: Record<string, { label: string; writes: number; cost: number }> = {
  standard: { label: "Standard", writes: 12_000, cost: 400 },
  large: { label: "Large", writes: 30_000, cost: 1200 },
};
const REDIS_COST = 150;
const REDIS_FSYNC_S = 1;
/** appendfsync everysec: a crash can lose about 1–2 s of writes. */
const REDIS_LOSS_S = 2;

const FLUSH_MS: Record<string, number> = { "250": 250, "1000": 1000, "5000": 5000, "30000": 30_000 };

const LAG_LIMIT_S = 5;
const LOCK_LIMIT_MS = 50;
const DB_BUSY_LIMIT = 0.8;
const LOSS_LIMIT_S = 2;
const BUDGET = 700;
const LAG_CHART_CAP = 120;
const LOCK_CHART_CAP = 500;

const catchesAt = (t: number) => BASE_RPS + (PEAK_RPS - BASE_RPS) * pulse(t, SPIKE.start, SPIKE.rise, SPIKE.hold, SPIKE.fall);

function read(c: BuildChoices) {
  const mode = c.total === "sharded" ? "sharded" : c.total === "buffer" ? "buffer" : "row";
  const shards = mode === "sharded" ? Math.max(1, Math.round(Number(c.shards) || 1)) : 1;
  const flushMs = FLUSH_MS[String(c.flush)] ?? 1000;
  const redis = c.board === "redis";
  const db = DBS[String(c.db)] ?? DBS.standard;
  return { mode, shards, flushMs, redis, db };
}

function monthlyCost(c: BuildChoices): number {
  const { redis, db } = read(c);
  return db.cost + (redis ? REDIS_COST : 0);
}

const fmtFlush = (ms: number) => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`);

export const day09Build: BuildDef = {
  title: "Count every snowflake",
  story:
    "Snowflake hunt opens at noon: players catch snowflakes, every catch adds one to the team total and to the player's score, and the top ten are on screen live. Catches climb from 2,000 to 20,000 a second within two minutes. Keep the total and the board fresh without melting the database.",
  startClock: "11:50",
  event: { t: SPIKE.start, label: "The hunt opens" },
  budget: BUDGET,
  knobs: [
    {
      id: "total",
      kind: "choice",
      label: "How catches reach the team total",
      default: "row",
      options: [
        { id: "row", label: "UPDATE one row", detail: "total = total + 1 on every catch" },
        { id: "sharded", label: "Sharded counter", detail: "add to one of N rows at random, sum them to read" },
        { id: "buffer", label: "Buffer and flush", detail: "each app server adds up in memory and writes the sum" },
      ],
    },
    {
      id: "shards",
      kind: "count",
      label: "Counter shards",
      detail: "rows the total is spread over",
      min: 1,
      max: 64,
      default: 8,
      visible: (c) => c.total === "sharded",
    },
    {
      id: "flush",
      kind: "choice",
      label: "Flush interval",
      default: "5000",
      options: [
        { id: "250", label: "250 ms", detail: "for buffered writes" },
        { id: "1000", label: "1 s", detail: "for buffered writes" },
        { id: "5000", label: "5 s", detail: "for buffered writes" },
        { id: "30000", label: "30 s", detail: "for buffered writes" },
      ],
    },
    {
      id: "board",
      kind: "choice",
      label: "Player scores and the top ten",
      default: "sql",
      options: [
        { id: "sql", label: "Scores table", detail: "UPDATE the player's row, ORDER BY to read" },
        { id: "redis", label: "Redis sorted set", detail: `ZINCRBY per catch, ZRANGE … REV to read · ${money(REDIS_COST)}/mo` },
      ],
    },
    {
      id: "db",
      kind: "choice",
      label: "Database",
      default: "standard",
      options: Object.entries(DBS).map(([id, d]) => ({
        id,
        label: d.label,
        detail: `${d.writes.toLocaleString("en-US")} writes/s · ${money(d.cost)}/mo`,
      })),
    },
  ],
  series: [
    { id: "lag", label: "Team total behind real catches", unit: "s", threshold: LAG_LIMIT_S, max: LAG_CHART_CAP },
    { id: "lock", label: "Wait for the hottest row", unit: "ms", threshold: LOCK_LIMIT_MS, max: LOCK_CHART_CAP },
    { id: "db", label: "Database busy", unit: "%", threshold: DB_BUSY_LIMIT * 100, max: 100 },
  ],
  diagram(c) {
    const { mode, shards, flushMs, redis, db } = read(c);
    const write = mode === "row" ? "UPDATE +1" : mode === "sharded" ? `+1 on 1 of ${shards}` : `sum every ${fmtFlush(flushMs)}`;
    return [
      { title: "Players", subtitle: "catch snowflakes", shape: "pill", edge: "catch" },
      { title: "Game API", subtitle: `${APP_SERVERS} servers${mode === "buffer" ? " · in-memory sums" : ""}`, edge: write },
      { title: "Postgres", subtitle: `${db.label.toLowerCase()} · team total${redis ? "" : " + scores"}`, shape: "db", edge: redis ? "and" : undefined },
      ...(redis ? [{ title: "Redis", subtitle: "sorted set of scores", shape: "db" as const }] : []),
    ];
  },
  monthlyCost,
  simulate(c) {
    const { mode, shards, flushMs, redis, db } = read(c);
    const points: SimPoint[] = [];
    let backlog = 0;
    let maxLag = 0;
    let maxLock = 0;
    let maxDb = 0;
    let maxQueuedS = 0;

    for (const t of timeline(MINUTES)) {
      const catches = catchesAt(t);
      // The hottest row: every catch, a 1/N share of them, or one write per app server per flush.
      const hotRow = mode === "row" ? catches : mode === "sharded" ? catches / shards : (APP_SERVERS * 1000) / flushMs;
      const counterWrites = mode === "buffer" ? hotRow : catches;
      const dbWrites = counterWrites + (redis ? 0 : catches);
      const rowBusy = hotRow / ROW_RPS;
      const dbBusy = dbWrites / db.writes;
      // Waiting for a lock on one row: an M/M/1 queue in front of a 2 ms update.
      const lockMs = rowBusy < 1 ? (ROW_LOCK_MS * rowBusy) / (1 - rowBusy) : Infinity;

      // Catches the total can absorb this minute; the rest wait and the total falls behind.
      const share = Math.min(1, ROW_RPS / hotRow, db.writes / dbWrites);
      const capacity = catches * share;
      backlog = Math.max(0, backlog + (catches - capacity) * 60);
      // Writes waiting their turn sit in the app servers' memory, so a crash loses them too.
      const queuedS = backlog / capacity;
      const lag = queuedS + (mode === "buffer" ? flushMs / 1000 : 0);
      maxQueuedS = Math.max(maxQueuedS, queuedS);

      maxLag = Math.max(maxLag, lag);
      maxLock = Math.max(maxLock, lockMs);
      maxDb = Math.max(maxDb, dbBusy);
      points.push({
        t,
        values: {
          lag: round(Math.min(lag, LAG_CHART_CAP), 1),
          lock: round(Math.min(lockMs, LOCK_CHART_CAP), 1),
          db: round(Math.min(dbBusy, 1) * 100, 1),
        },
      });
    }

    const cost = monthlyCost(c);
    const lost = Math.max(maxQueuedS + (mode === "buffer" ? flushMs / 1000 : 0), redis ? REDIS_LOSS_S : 0);
    const checks = [
      {
        id: "lag",
        label: `The team total is never more than ${LAG_LIMIT_S} s behind`,
        pass: maxLag <= LAG_LIMIT_S,
        detail: maxLag > LAG_CHART_CAP ? `over ${LAG_CHART_CAP} s behind at worst` : `${round(maxLag, 1)} s behind at worst`,
      },
      {
        id: "lock",
        label: `Writes wait under ${LOCK_LIMIT_MS} ms for a row lock`,
        pass: maxLock <= LOCK_LIMIT_MS,
        detail: Number.isFinite(maxLock) ? `${round(maxLock, 1)} ms at worst` : "the hottest row is over capacity",
      },
      {
        id: "db",
        label: `Database stays under ${DB_BUSY_LIMIT * 100}% busy`,
        pass: maxDb < DB_BUSY_LIMIT,
        detail: `peak ${round(maxDb * 100)}%`,
      },
      {
        id: "loss",
        label: `A crash loses at most ${LOSS_LIMIT_S} s of catches`,
        pass: lost <= LOSS_LIMIT_S,
        detail: lost > LAG_CHART_CAP ? `over ${LAG_CHART_CAP} s of catches lost` : lost ? `up to ${round(lost, 2)} s lost` : "nothing lost",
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
    lag: "If writes can't keep up, catches queue and the total falls behind. Find what limits the rate: one row, or the whole database.",
    lock: "Every UPDATE of the same row waits for the one before it: 2 ms each is 500 a second, no matter how big the server. Spread the writes or make fewer of them.",
    db: "Count writes a second at the peak. Spreading them over more rows doesn't make them fewer — adding them up first does. And does every player's score need to live in Postgres?",
    loss: "Whatever sits in memory is gone when a server dies. How long do you hold it before writing?",
    budget: "A bigger database buys time, but the write count still grows with players. Make fewer writes instead.",
  },
  spec: {
    know: [
      `Catches come in at ${BASE_RPS.toLocaleString("en-US")} a second before noon, climb to ${PEAK_RPS.toLocaleString("en-US")} a second within ${SPIKE.rise} minutes of the opening, hold for ${SPIKE.hold} minutes and ease off over ${SPIKE.fall}.`,
      "Every catch adds one to the team total and one to the player's score. Postgres is the record prizes are paid on.",
      `An UPDATE holds its row lock for ${ROW_LOCK_MS} ms, so one row takes at most ${ROW_RPS} updates a second. Waits grow like a queue as it fills up.`,
      `A sharded counter sends each catch to one of N rows at random. A buffer adds catches up in memory on each of the ${APP_SERVERS} app servers and writes one sum per flush.`,
      `The standard database takes ${DBS.standard.writes.toLocaleString("en-US")} writes a second (${money(DBS.standard.cost)}/mo), the large one ${DBS.large.writes.toLocaleString("en-US")} (${money(DBS.large.cost)}/mo).`,
      `With a scores table every catch is also an UPDATE of the player's row. A Redis sorted set (${money(REDIS_COST)}/mo) takes the per-catch score updates off Postgres; scores are copied from Redis into Postgres in one batch a minute (too few writes to matter), so Postgres stays the record. Redis writes its log to disk every ${REDIS_FSYNC_S} s, so a crash can lose about 1–${REDIS_LOSS_S} s of scores.`,
      "Writes that don't fit wait in line in the app servers' memory; the total is behind by that line plus, for a buffer, one flush interval. A crash loses whatever was still in memory: the waiting line and the unflushed buffer.",
    ],
    pass: [
      `The team total is never more than ${LAG_LIMIT_S} s behind`,
      `Writes wait under ${LOCK_LIMIT_MS} ms for a row lock`,
      `Database stays under ${DB_BUSY_LIMIT * 100}% busy`,
      `A crash loses at most ${LOSS_LIMIT_S} s of catches`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Sharded counters",
        url: "https://cloud.google.com/firestore/docs/solutions/counters",
        note: "Why one hot document or row caps your write rate, and how shards spread it.",
      },
      {
        title: "Redis sorted sets",
        url: "https://redis.io/docs/latest/develop/data-types/sorted-sets/",
        note: "ZINCRBY and ZRANGE … REV (formerly ZREVRANGE): a live leaderboard in two commands.",
      },
    ],
  },
};
