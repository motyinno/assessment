import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day07Quiz: Question[] = [
  {
    id: "backend-load",
    kind: "estimate",
    prompt:
      "At the peak shoppers type 3,000 keystrokes a second. A 150 ms debounce sends 0.5 searches per keystroke, and the prefix cache answers 55% of searches. How many searches a second reach the search cluster?",
    unit: "searches/s",
    answer: 3000 * 0.5 * (1 - 0.55),
    tolerance: 0.1,
    placeholder: "e.g. 1000",
    helpers: [{ label: "percent → share", op: "÷", value: 100 }],
    explanation:
      "3,000 × 0.5 = 1,500 searches, and 45% of those miss the cache: 675 a second. Two cheap tricks in the browser and in front of the cluster cut the load more than fourfold before you buy a single node.",
  },
  {
    id: "inverted",
    kind: "choice",
    prompt: "Why does a search cluster find \"gift\" among 2 million products in milliseconds, when LIKE '%gift%' takes 400 ms?",
    options: [
      {
        id: "a",
        text: "It keeps an inverted index: for every word, the list of products that contain it",
        why: "Looking up \"gift\" reads one short list instead of every product's text. Matching several words means intersecting lists.",
      },
      {
        id: "b",
        text: "It keeps all the products in memory",
        why: "Memory helps, but scanning 2 million descriptions in RAM is still a scan. The win is not reading what can't match.",
      },
      {
        id: "c",
        text: "It runs the LIKE on many machines at once",
        why: "Spreading a full scan over shards makes it faster per query, not cheaper. Every search still reads everything.",
      },
      {
        id: "d",
        text: "It only searches product titles",
        why: "Search engines index descriptions too. The speed comes from the data structure, not from reading less of each product.",
      },
    ],
    correct: "a",
    explanation:
      "An inverted index maps each term to the documents that contain it, like the index at the back of a book. A query becomes a few lookups and list merges — far less than a scan, even though the lists grow with the catalog. For search as you type, the index also stores word prefixes (edge n-grams), so \"gif\" already finds \"gift\".",
  },
  {
    id: "size",
    kind: "estimate",
    prompt:
      "Each of 2,000,000 products has about 500 bytes of searchable text, and the index (leaving aside the prefix n-grams) takes about the same space as the text. The cluster keeps 3 copies of everything. How many GB is that?",
    unit: "GB",
    answer: (2_000_000 * 500 * 2 * 3) / 1e9,
    tolerance: 0.15,
    placeholder: "e.g. 20",
    helpers: [{ label: "bytes → GB", op: "÷", value: 1e9, display: "10⁹" }],
    explanation:
      "2M × 500 bytes = 1 GB of text, plus about 1 GB of index, so 2 GB per copy. Three copies make 6 GB. Prefix n-grams can make the index 2–3× bigger, and it still fits comfortably on every node, so you add nodes for throughput and safety, not for space.",
  },
  {
    id: "sync",
    kind: "choice",
    prompt: "A seller changes a price in the main database. How should the search index find out?",
    options: [
      {
        id: "a",
        text: "The API writes to the database and then to the search cluster",
        why: "If the second write fails or the server dies in between, search keeps the old price forever and nobody notices.",
      },
      {
        id: "b",
        text: "Rebuild the whole index every night",
        why: "Prices could be a day old. The rush is happening now.",
      },
      {
        id: "c",
        text: "Stream changes from the database (change data capture or an outbox) into the indexer",
        why: "Every committed change is picked up and applied in order, even after an outage, without the API having to write twice.",
      },
      {
        id: "d",
        text: "Search queries the database for every result's price",
        why: "A real option: one batched primary-key lookup for the 20 results is cheap and keeps prices exact. But filters like \"under $50\" still run on the index's copy of the price, so the index has to stay in sync anyway.",
      },
    ],
    correct: "c",
    explanation:
      "Treat the database as the source of truth and the index as a copy fed from its change log. Dual writes drift apart; a change stream catches up after any hiccup. Fetching the displayed price by id on top of that is a common extra safety net.",
  },
  {
    id: "typos",
    kind: "choice",
    prompt: "A shopper types \"bluetoth speker\". What lets search still find Bluetooth speakers?",
    options: [
      {
        id: "a",
        text: "Fuzzy matching: accept terms within one or two edits of an indexed word",
        why: "\"bluetoth\" is one missing letter away from \"bluetooth\". The engine expands it to nearby terms in the index and ranks exact matches higher.",
      },
      {
        id: "b",
        text: "LIKE '%blue%' on the main database",
        why: "That matches blue jeans and blueberry jam, still scans everything, and \"speker\" matches nothing.",
      },
      {
        id: "c",
        text: "A bigger prefix cache",
        why: "The cache only remembers answers to queries already asked. It doesn't make a misspelled query match.",
      },
      {
        id: "d",
        text: "Stemming",
        why: "Stemming folds \"speakers\" into \"speaker\". It doesn't fix letters that are missing.",
      },
    ],
    correct: "a",
    explanation:
      "Typo tolerance is edit distance over the index's terms. Keep it to one or two edits and skip it for very short words, or \"cat\" starts matching \"car\" and \"hat\".",
  },
  {
    id: "parts",
    kind: "matching",
    prompt: "Match each part of a search engine to its job.",
    left: [
      { id: "tokenizer", text: "Tokenizer" },
      { id: "stemming", text: "Stemming" },
      { id: "ranking", text: "Ranking" },
      { id: "shard", text: "Shard" },
    ],
    right: [
      { id: "order", text: "Puts the best matches first" },
      { id: "split", text: "Splits \"gift-wrapped mugs\" into separate words" },
      { id: "slice", text: "One slice of the index, so it spreads over nodes" },
      { id: "root", text: "Treats \"mugs\" and \"mug\" as the same word" },
    ],
    pairs: { tokenizer: "split", stemming: "root", ranking: "order", shard: "slice" },
    explanation:
      "Text goes through the tokenizer and stemmer on the way into the index and again at query time, so both sides speak the same words. Ranking orders what matched, and shards let the index grow past one machine.",
  },
];
