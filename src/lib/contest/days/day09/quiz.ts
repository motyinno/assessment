import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day09Quiz: Question[] = [
  {
    id: "shards",
    kind: "estimate",
    prompt:
      "One counter row takes at most 500 updates a second. You want to absorb 20,000 catches a second with every shard at most 80% busy. How many shards do you need?",
    unit: "shards",
    answer: 20_000 / (500 * 0.8),
    tolerance: 0.15,
    placeholder: "e.g. 10",
    explanation:
      "Each shard can take 500 × 0.8 = 400 a second, so 20,000 ÷ 400 = 50 shards. Reading the total now means summing 50 rows — and Postgres still does all 20,000 writes a second. Shards fix the lock, not the write volume.",
  },
  {
    id: "buffer-writes",
    kind: "estimate",
    prompt:
      "Instead, each of 10 app servers adds catches up in memory and writes one sum to the total every second. How many times fewer writes does the total get than at 20,000 catches a second?",
    unit: "× fewer",
    answer: 20_000 / 10,
    tolerance: 0.15,
    placeholder: "e.g. 100",
    explanation:
      "10 servers × 1 flush a second = 10 writes a second instead of 20,000: 2,000 times fewer. The price is a total up to a second behind, and a second of catches lost if a server dies before it flushes.",
  },
  {
    id: "flush",
    kind: "choice",
    prompt: "You buffer catches in memory and flush every 30 seconds. What goes wrong?",
    options: [
      {
        id: "a",
        text: "Nothing — fewer writes is always better",
        why: "Fewer writes, yes, but the total is now up to 30 s behind and a crash throws away 30 s of catches.",
      },
      {
        id: "b",
        text: "A crashed server loses up to 30 s of catches, and the total lags by as much",
        why: "Right. The flush interval is your durability and freshness budget at the same time. Pick the longest interval both can live with.",
      },
      {
        id: "c",
        text: "The row lock gets busier",
        why: "The opposite: one write per server per 30 s is almost nothing for the row.",
      },
      {
        id: "d",
        text: "The database fills up with buffered rows",
        why: "The buffer lives in the app server's memory; the database sees only the sums.",
      },
    ],
    correct: "b",
    explanation:
      "Write buffering trades freshness and durability for throughput. At 1 s a crash loses about a second of catches — in the same range as Redis's own 1–2 s with appendfsync everysec — and you still cut writes by thousands of times.",
  },
  {
    id: "top-ten",
    kind: "choice",
    prompt: "The homepage asks for the top ten 3,000 times a second. Scores are in a Postgres table. What's the best fix?",
    options: [
      {
        id: "a",
        text: "Add an index on score",
        why: "It makes each read cheaper, but every catch now also updates the index, and the table still takes 20,000 writes a second.",
      },
      {
        id: "b",
        text: "Keep scores in a Redis sorted set: ZINCRBY per catch, ZRANGE scores 0 9 REV to read",
        why: "Right. A sorted set keeps members ordered as they change, so both the update and the top ten are logarithmic and stay in memory.",
      },
      {
        id: "c",
        text: "Run ORDER BY score DESC LIMIT 10 on a read replica",
        why: "It moves the reads, but the replica still applies every one of the 20,000 writes a second and lags behind the primary.",
      },
      {
        id: "d",
        text: "Recompute the top ten in a nightly job",
        why: "A live leaderboard that updates tomorrow isn't live.",
      },
    ],
    correct: "b",
    explanation:
      "Leaderboards are what sorted sets were made for. Let Redis take the hot updates and serve the ordered view, and snapshot scores into Postgres in batches (say once a minute) so Postgres stays the record prizes are paid on.",
  },
  {
    id: "ties",
    kind: "choice",
    prompt: "Two players both have 1,204 snowflakes. In a Redis sorted set, who is shown first?",
    options: [
      {
        id: "a",
        text: "Whoever reached 1,204 first",
        why: "Redis doesn't remember when a score was reached. If you need that, encode it into the score yourself.",
      },
      {
        id: "b",
        text: "A random one, different on every read",
        why: "Sorted sets are deterministic: equal scores are ordered the same way every time.",
      },
      {
        id: "c",
        text: "The one whose member name sorts later (in a REV range)",
        why: "Right. Ties are broken by the member string, byte by byte. To reward whoever got there first, fold the time into the score itself.",
      },
      {
        id: "d",
        text: "Both are shown at the same position, and the list gets 11 entries",
        why: "ZRANGE 0 9 REV always returns exactly ten members if there are ten.",
      },
    ],
    correct: "c",
    explanation:
      "Equal scores fall back to lexicographic order of the member. When ties matter for prizes, make the score itself carry the tie-breaker — the batch snapshot into Postgres then keeps the same order.",
  },
  {
    id: "commands",
    kind: "matching",
    prompt: "Match each Redis command to its job in the game.",
    left: [
      { id: "zincrby", text: "ZINCRBY" },
      { id: "zrevrange", text: "ZRANGE … REV" },
      { id: "zrevrank", text: "ZREVRANK" },
      { id: "pfadd", text: "PFADD / PFCOUNT" },
    ],
    right: [
      { id: "rank", text: "\"You're #4,812\" for one player" },
      { id: "add", text: "Add a catch to a player's score" },
      { id: "unique", text: "Roughly how many different people played today, in 12 KB" },
      { id: "top", text: "The top ten for the homepage" },
    ],
    pairs: { zincrby: "add", zrevrange: "top", zrevrank: "rank", pfadd: "unique" },
    explanation:
      "Sorted sets cover scores, the top list and any player's rank (ZRANGE … REV replaced ZREVRANGE in Redis 6.2). HyperLogLog (PFADD/PFCOUNT) counts distinct players within about 1% using a fixed 12 KB, however many there are.",
  },
];
