import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day02Quiz: Question[] = [
  {
    id: "size",
    kind: "estimate",
    prompt: "Sleighbell keeps 100,000,000 short links, about 500 bytes each with the target URL and owner. How many gigabytes would it take to hold all of them in a cache?",
    unit: "GB",
    answer: (100_000_000 * 500) / 1e9,
    tolerance: 0.15,
    placeholder: "e.g. 20",
    helpers: [{ label: "bytes → GB", op: "÷", value: 1e9, display: "10⁹" }],
    explanation:
      "100M × 500 B = 50 GB. It fits in one large cache node, but you rarely need all of it: most clicks go to a small share of links, so a few gigabytes of the popular ones answer most lookups.",
  },
  {
    id: "rate",
    kind: "estimate",
    prompt: "Links are opened 500,000,000 times a day. What is the average number of redirects per second?",
    unit: "/s",
    answer: 500_000_000 / 86_400,
    tolerance: 0.15,
    placeholder: "e.g. 1000",
    helpers: [{ label: "day → seconds", op: "÷", value: 86_400, display: "86,400" }],
    explanation:
      "500M ÷ 86,400 ≈ 5,800 a second. Traffic isn't flat, though: plan for peaks several times the average, and a viral link can bring ten times more in minutes.",
  },
  {
    id: "redirect",
    kind: "choice",
    prompt: "Makers can change where a link points. Which redirect should the API send?",
    options: [
      {
        id: "a",
        text: "301 Moved Permanently",
        why: "Browsers and proxies may remember a 301 forever, so after an edit some people keep going to the old page and you never see their clicks again.",
      },
      {
        id: "b",
        text: "302 Found",
        why: "A 302 is temporary: browsers ask again next time, so an edit takes effect and every click is counted. You pay for it with more lookups.",
      },
      {
        id: "c",
        text: "200 with the wishlist page itself",
        why: "Then the short-link service has to render every wishlist, and the address bar keeps the short link instead of the real page.",
      },
      {
        id: "d",
        text: "404 and a link in the body",
        why: "It tells crawlers and browsers the link doesn't exist, and every visitor has to click twice.",
      },
    ],
    correct: "b",
    explanation:
      "Use 301 only when the target will never change and you don't need to count clicks. Editable links with analytics want 302 (or 307), and a cache on your side keeps those repeat lookups cheap.",
  },
  {
    id: "codes",
    kind: "choice",
    prompt: "How should the short codes be generated?",
    options: [
      {
        id: "a",
        text: "A counter, written in base 62",
        why: "Codes are short and never collide, but they're guessable: anyone can walk k3Xa9, k3Xb0, … and read every wishlist. Shuffle or encrypt the number if lists are private.",
      },
      {
        id: "b",
        text: "The first 7 characters of a hash of the target URL",
        why: "Two lists with the same target get the same code, and different targets eventually collide, so you still need a check and a retry.",
      },
      {
        id: "c",
        text: "7 random base-62 characters, retried on the rare collision",
        why: "62⁷ is about 3.5 trillion codes, so with 100M links a clash is roughly 1 in 35,000 and a unique index catches it. Codes are short and hard to guess one at a time, though about 1 random guess in 35,000 still hits a real link, so lookups need rate limiting too (day 3).",
      },
      {
        id: "d",
        text: "A UUID",
        why: "No collisions and not guessable, but 36 characters isn't a short link anymore.",
      },
    ],
    correct: "c",
    explanation:
      "Short, hard to guess and cheap to check: random codes with a unique constraint are the usual choice. A counter is fine when the links are public and you want the shortest codes possible.",
  },
  {
    id: "terms",
    kind: "matching",
    prompt: "Match each caching term to what it means.",
    left: [
      { id: "aside", text: "Cache-aside" },
      { id: "through", text: "Write-through" },
      { id: "ttl", text: "TTL" },
      { id: "lru", text: "LRU" },
    ],
    right: [
      { id: "expire", text: "How long an entry may live before it's thrown away" },
      { id: "evict", text: "When the cache is full, drop what was used longest ago" },
      { id: "miss", text: "On a miss, the app reads the database and fills the cache" },
      { id: "write", text: "Every write updates the cache and the database together" },
    ],
    pairs: { aside: "miss", through: "write", ttl: "expire", lru: "evict" },
    explanation:
      "Cache-aside and write-through decide who fills the cache; TTL and LRU decide when entries leave. A short-link service usually runs cache-aside with a TTL, and deletes the key when a link is edited.",
  },
  {
    id: "hot-key",
    kind: "choice",
    prompt: "A celebrity shares one link and it gets 200,000 clicks a second. Every lookup lands on the same cache node, which tops out around 100,000 operations a second. What helps the most?",
    options: [
      {
        id: "a",
        text: "Add more cache shards (nodes in the cluster)",
        why: "The key still hashes to one node, so that node stays just as busy while the new ones sit idle.",
      },
      {
        id: "b",
        text: "Keep a tiny copy of the hottest keys in each API server's memory for a few seconds",
        why: "A few seconds of local caching turns 200,000 lookups a second into one per API server every few seconds, and a short expiry keeps edits nearly fresh.",
      },
      {
        id: "c",
        text: "Lower the TTL so the key expires sooner",
        why: "It makes things worse: every expiry sends a burst of misses to the database at the same moment.",
      },
      {
        id: "d",
        text: "Move the link to its own database",
        why: "The database isn't the bottleneck here: the single cache node's CPU and network are.",
      },
    ],
    correct: "b",
    explanation:
      "Hot keys defeat sharding because one key lives in one place. A short-lived local copy, cache replicas, or several copies of the key (link#1 … link#8, read at random) spread the load; that's why a small in-process cache in front of a shared one is so common.",
  },
];
