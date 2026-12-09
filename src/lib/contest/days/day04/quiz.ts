import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day04Quiz: Question[] = [
  {
    id: "scan",
    kind: "estimate",
    prompt: "“My orders” filters the 50,000,000-row orders table by customer, and there's no index on that column. The database scans about 1,000,000 rows a second. How many seconds does one page load take?",
    unit: "s",
    answer: 50_000_000 / 1_000_000,
    tolerance: 0.15,
    placeholder: "e.g. 5",
    helpers: [],
    explanation:
      "50M ÷ 1M = 50 seconds for every page view, and each one keeps a CPU busy the whole time. An index on the customer column turns it into a lookup of a few rows. No number of replicas fixes a missing index.",
  },
  {
    id: "lag",
    kind: "estimate",
    prompt: "During a lag spike, replicas are 20 s behind, and customers place 300 orders a second. Until a replica has a customer's order, their reads go to the primary: on average 1 read right after ordering plus 1 for every 10 s they wait. How many reads a second does that send to the primary?",
    unit: "reads/s",
    answer: 300 * (1 + 20 / 10),
    tolerance: 0.15,
    placeholder: "e.g. 500",
    helpers: [],
    explanation:
      "Each order brings 1 + 20 ÷ 10 = 3 reads, × 300 orders = 900 a second. On a normal day, with 0.2 s of lag, it's barely 300. That's why waiting for the replica beats a fixed window: you pay for the lag only while it's there.",
  },
  {
    id: "what-lag",
    kind: "choice",
    prompt: "During the 9:20 bulk price update, a customer places an order, and a second later “My orders” doesn't show it. The replicas are up and replaying normally, just 15 s behind. What happened?",
    options: [
      {
        id: "a",
        text: "The order was lost and needs to be placed again",
        why: "The primary confirmed it, so it's safe. Asking them to order again is exactly how the duplicates happen.",
      },
      {
        id: "b",
        text: "The read went to a replica that hasn't applied the write yet",
        why: "Asynchronous replicas copy writes after the primary confirms them. Right now they're 15 s behind, so for those 15 s the replica is an older version of the truth.",
      },
      {
        id: "c",
        text: "The browser cached the old page",
        why: "The page wasn't cached: it was read fresh, from a replica that is 15 s behind. A cached page would also look stale on quiet days, not only during the bulk update.",
      },
      {
        id: "d",
        text: "Two customers wrote the same row and one write won",
        why: "Every order is a new row, so there's nothing to conflict over.",
      },
    ],
    correct: "b",
    explanation:
      "That's replication lag. The fix is read-your-writes: remember the log position of the user's last write (an LSN or GTID) and read their data from a replica only once it has replayed that far, otherwise from the primary. A fixed “primary for N seconds” window is a cheaper guess that fails whenever lag spikes past N.",
  },
  {
    id: "failover",
    kind: "choice",
    prompt: "The primary dies, and you promote an asynchronous replica that was 3 seconds behind. What happens to the orders from those 3 seconds?",
    options: [
      {
        id: "a",
        text: "The new primary fetches them from the old one",
        why: "The old primary is dead; there's nobody to fetch from. That's the whole problem.",
      },
      {
        id: "b",
        text: "They're lost, even though customers were told the order went through",
        why: "With async replication, a confirmed write can exist only on the primary. Losing it loses the write: the data you lose — your effective recovery point — is the lag.",
      },
      {
        id: "c",
        text: "The replica refuses to be promoted until it catches up",
        why: "It can't catch up from a dead primary, and waiting means the shop stays down.",
      },
      {
        id: "d",
        text: "Nothing: replicas have every confirmed write by definition",
        why: "Only synchronous replicas do, and they slow every write down to wait for them.",
      },
    ],
    correct: "b",
    explanation:
      "Asynchronous replication trades a little data at risk for fast writes. If losing seconds of orders isn't acceptable, keep at least one replica synchronous, or confirm orders only once a replica has them.",
  },
  {
    id: "pages",
    kind: "choice",
    prompt: "A long-time customer scrolls “My orders” to page 500. Which way of fetching pages stays fast?",
    options: [
      {
        id: "a",
        text: "OFFSET 10,000 LIMIT 20",
        why: "The database still walks past the first 10,000 rows to throw them away, so deep pages get slower and slower.",
      },
      {
        id: "b",
        text: "WHERE (created_at, id) < (the last ones you showed), LIMIT 20",
        why: "With an index on (customer, created_at, id) the database jumps straight to the spot, so page 500 costs the same as page 1. The id breaks ties between orders placed in the same instant.",
      },
      {
        id: "c",
        text: "Load all orders once and page in the browser",
        why: "Fine for ten orders, not for thousands, and the list goes stale as soon as a new one comes in.",
      },
      {
        id: "d",
        text: "Cache every page of every customer",
        why: "Most pages are read once. You'd pay for memory and invalidation for almost no hits.",
      },
    ],
    correct: "b",
    explanation:
      "Cursor (keyset) pagination uses an index to start where the last page ended. Sorting on a unique key, (created_at, id) rather than created_at alone, keeps it from skipping or repeating orders that share a timestamp, and new orders arriving at the top don't shift the pages someone is scrolling through.",
  },
  {
    id: "parts",
    kind: "matching",
    prompt: "Match each part to its job.",
    left: [
      { id: "primary", text: "Primary" },
      { id: "replica", text: "Read replica" },
      { id: "pool", text: "Connection pool" },
      { id: "index", text: "Index" },
    ],
    right: [
      { id: "conn", text: "Reuses a few open database connections for many requests" },
      { id: "find", text: "Finds matching rows without reading the whole table" },
      { id: "write", text: "Accepts every write and decides their order" },
      { id: "read", text: "Serves reads from a copy that may be a little behind" },
    ],
    pairs: { primary: "write", replica: "read", pool: "conn", index: "find" },
    explanation:
      "Replicas scale reads, not writes; the primary still takes them all. A pool keeps the database from drowning in connections, and indexes make each query cheap enough that you need fewer of either.",
  },
];
