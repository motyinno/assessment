import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day06Quiz: Question[] = [
  {
    id: "amplification",
    kind: "estimate",
    prompt:
      "Shoppers pay 20 times a second. The provider stops answering, and checkout retries every timed-out call up to 3 more times. How many calls a second does the struggling provider get?",
    unit: "calls/s",
    answer: 20 * (1 + 3),
    tolerance: 0.05,
    placeholder: "e.g. 50",
    explanation:
      "Each payment becomes 1 + 3 = 4 calls, so 80 a second — four times the normal load, aimed at a service that is already failing. That's how a slowdown becomes an outage. Retries need a cap, and the cap should be small.",
  },
  {
    id: "success",
    kind: "estimate",
    prompt: "While the provider is slow, 20% of calls time out, each attempt independently. With 2 retries, what percent of payments still end with no answer?",
    unit: "%",
    answer: 0.2 ** 3 * 100,
    tolerance: 0.15,
    placeholder: "e.g. 5",
    helpers: [{ label: "share → percent", op: "×", value: 100 }],
    explanation:
      "A payment ends with no answer only if all three attempts time out: 0.2 × 0.2 × 0.2 = 0.8%. So 99.2% get an answer. Each retry multiplies the failure rate by 0.2 — the first one buys a lot, later ones buy little and cost time.",
  },
  {
    id: "key",
    kind: "choice",
    prompt: "Where should the idempotency key for a payment come from?",
    options: [
      {
        id: "a",
        text: "A fresh random id for every call to the provider",
        why: "Each retry has a new key, so the provider sees each one as a new charge. That's exactly the double charge you're trying to stop.",
      },
      {
        id: "b",
        text: "A payment-attempt id, created and saved with the order before the first call",
        why: "Every retry of this attempt carries the same key, even after a crash and restart, so the provider charges at most once. If the shopper tries a new card after a decline, that's a new attempt with a new key.",
      },
      {
        id: "c",
        text: "A hash of the card number and the amount",
        why: "Two real orders for the same $30 on the same card would collide, and the second one would silently not be charged.",
      },
      {
        id: "d",
        text: "The current timestamp",
        why: "A retry happens later, so it gets a different timestamp and a different key.",
      },
    ],
    correct: "b",
    explanation:
      "The key identifies one payment attempt, not one HTTP call. Generate it once and store it before calling out, so every retry, from any server, reuses it. Providers like Stripe remember the first result for a key, declines included, so a deliberate new attempt — another card, a changed amount — needs a fresh key.",
  },
  {
    id: "jitter",
    kind: "choice",
    prompt: "You already use exponential backoff. Why add jitter?",
    options: [
      {
        id: "a",
        text: "So shoppers who failed together don't all retry at the same moment",
        why: "When a blip fails 40 calls at 9:15:00, all 40 would retry at 9:15:02, then the unlucky ones together at 9:15:06… Random waits spread each wave into a trickle.",
      },
      {
        id: "b",
        text: "So each shopper retries sooner",
        why: "Full jitter shortens the average wait, but that's a side effect. The point is breaking up the lockstep.",
      },
      {
        id: "c",
        text: "So the provider can tell retries from new calls",
        why: "Timing tells the provider nothing. That's what an idempotency key is for.",
      },
      {
        id: "d",
        text: "So fewer retries are sent in total",
        why: "Jitter doesn't change how many retries happen, only when they arrive.",
      },
    ],
    correct: "a",
    explanation:
      "Backoff decides how long to wait, jitter decides that not everyone waits the same. Without it, synchronized clients hit a recovering service in spikes and knock it down again.",
  },
  {
    id: "unknown",
    kind: "choice",
    prompt: "Your last attempt timed out and you've given up. The charge may or may not have gone through. What do you do with the order?",
    options: [
      {
        id: "a",
        text: "Mark it failed and ask the shopper to pay again",
        why: "If the charge did go through, paying again is the double charge — this time caused by your own message.",
      },
      {
        id: "b",
        text: "Mark it paid and ship",
        why: "If the charge didn't go through, you just shipped a free gift.",
      },
      {
        id: "c",
        text: "Mark it pending and settle it from the provider's webhook or a status check",
        why: "Tell the shopper you're confirming the payment. The provider's webhook, or a status check (re-send with the same idempotency key, or look up by your attempt id), gives you the real answer.",
      },
      {
        id: "d",
        text: "Keep retrying until the provider answers",
        why: "The shopper waits forever, and you're hammering the provider at its worst moment.",
      },
    ],
    correct: "c",
    explanation:
      "After a timeout the state is unknown, so model it as unknown. Settle it later from the source of truth — a webhook or a status call — and a nightly reconciliation catches anything that slips through.",
  },
  {
    id: "delivery",
    kind: "matching",
    prompt: "Match each term to what it means for a payment.",
    left: [
      { id: "most", text: "At-most-once" },
      { id: "least", text: "At-least-once" },
      { id: "effectively", text: "Effectively-once" },
      { id: "outbox", text: "Outbox" },
    ],
    right: [
      { id: "retry-key", text: "Retry freely; the idempotency key makes repeats harmless" },
      { id: "never-retry", text: "Never retry: no double charges, but some payments are lost" },
      { id: "table", text: "Save the order and \"charge me\" in one transaction, send it afterwards" },
      { id: "maybe-twice", text: "Retry until it works: nothing is lost, but some cards are charged twice" },
    ],
    pairs: { most: "never-retry", least: "maybe-twice", effectively: "retry-key", outbox: "table" },
    explanation:
      "Networks give you at-most-once or at-least-once. Effectively-once is at-least-once plus idempotency. The outbox makes sure the intent to charge is never lost between your database and the call out.",
  },
];
