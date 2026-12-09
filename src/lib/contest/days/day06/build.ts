import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const MINUTES = 40;
const SLOW = { start: 15, minutes: 10 };
const PAY_RPS = 20;
const NORMAL_S = 0.3;
/** How calls answer while the provider is slow; the rest never answer, but the charge still goes through. */
const SLOW_ANSWERS = [
  { share: 0.45, seconds: 1.5 },
  { share: 0.35, seconds: 2.5 },
];
const HANG_SHARE = 0.2;

const TIMEOUTS = [1, 2, 3, 5, 10];
const BACKOFF_BASE_S = 0.5;
/** How tightly retries of shoppers who failed together bunch up at the provider. */
const WAVE = { none: 4, exponential: 2.5, jitter: 1 } as const;

const SERVICE_COST = 300;
const KEY_STORE_COST = 60;

const FAIL_LIMIT = 0.01;
const LOAD_LIMIT = 1.5;
const WAIT_LIMIT_S = 12;
const BUDGET = 400;

type Backoff = keyof typeof WAVE;

function read(c: BuildChoices) {
  const t = Number(c.timeout);
  const timeout = TIMEOUTS.includes(t) ? t : 10;
  const retries = Math.min(5, Math.max(0, Math.round(Number(c.retries) || 0)));
  const backoff: Backoff = c.backoff === "exponential" || c.backoff === "jitter" ? c.backoff : "none";
  const keys = c.keys === "on";
  return { timeout, retries, backoff, keys };
}

function monthlyCost(c: BuildChoices): number {
  return SERVICE_COST + (read(c).keys ? KEY_STORE_COST : 0);
}

/** Longest wait before retry number k (1-based). */
const delayBefore = (backoff: Backoff, k: number) => (backoff === "none" ? 0 : BACKOFF_BASE_S * 2 ** (k - 1));

function slowOutcome(timeout: number, retries: number, backoff: Backoff) {
  // Share of attempts that get no answer within the timeout.
  const p = HANG_SHARE + SLOW_ANSWERS.filter((a) => a.seconds > timeout).reduce((s, a) => s + a.share, 0);
  const failed = p ** (retries + 1);
  let attempts = 0;
  for (let k = 0; k <= retries; k++) attempts += p ** k;
  let worst = (retries + 1) * timeout;
  for (let k = 1; k <= retries; k++) worst += delayBefore(backoff, k);
  const load = 1 + WAVE[backoff] * (attempts - 1);
  return { p, failed, attempts, worst, load };
}

export const day06Build: BuildDef = {
  title: "Stop the double charges",
  story:
    "At 9:15 the payment provider slows down for ten minutes: calls that took 300 ms now take seconds, and some never answer at all. Keep checkouts succeeding, never charge anyone twice, don't pile extra load on a provider that's already struggling, and give every shopper an answer within 12 seconds.",
  startClock: "9:00",
  event: { t: SLOW.start, label: "Provider slows down" },
  budget: BUDGET,
  knobs: [
    {
      id: "timeout",
      kind: "choice",
      label: "Timeout per call",
      default: "10",
      options: TIMEOUTS.map((s) => ({ id: String(s), label: `${s} s`, detail: s === 10 ? "the HTTP client's default" : "then give up on this attempt" })),
    },
    {
      id: "retries",
      kind: "count",
      label: "Retries",
      detail: "extra attempts after a timeout",
      min: 0,
      max: 5,
      default: 0,
    },
    {
      id: "backoff",
      kind: "choice",
      label: "Wait between attempts",
      default: "none",
      options: [
        { id: "none", label: "Retry right away", detail: "no wait" },
        { id: "exponential", label: "Exponential backoff", detail: `${BACKOFF_BASE_S} s, then 1 s, 2 s, 4 s…` },
        { id: "jitter", label: "Exponential with full jitter", detail: "a random wait between 0 and the exponential delay" },
      ],
    },
    {
      id: "keys",
      kind: "choice",
      label: "Idempotency key",
      default: "off",
      options: [
        { id: "off", label: "None", detail: "every call is a new charge" },
        { id: "on", label: "One key per order", detail: `sent with every attempt · key store ${money(KEY_STORE_COST)}/mo` },
      ],
    },
  ],
  series: [
    { id: "failed", label: "Failed payments", unit: "%", threshold: FAIL_LIMIT * 100, max: 30 },
    { id: "load", label: "Calls to the provider", unit: "× normal", threshold: LOAD_LIMIT, max: 4 },
    { id: "doubles", label: "Double charges", unit: "/min", threshold: 0 },
    { id: "wait", label: "Longest checkout wait", unit: "s", threshold: WAIT_LIMIT_S, max: 30 },
  ],
  diagram(c) {
    const { timeout, retries, backoff, keys } = read(c);
    const policy = retries
      ? `${retries} ${retries === 1 ? "retry" : "retries"} · ${backoff === "none" ? "right away" : backoff === "jitter" ? "backoff + jitter" : "backoff"}`
      : "no retries";
    return [
      { title: "Shopper", subtitle: "clicks Pay", shape: "pill", edge: "POST" },
      { title: "Checkout", subtitle: `timeout ${timeout} s · ${policy}`, edge: keys ? "charge + key" : "charge" },
      ...(keys ? [{ title: "Key store", subtitle: "order id → result", shape: "db" as const, edge: "charge" }] : []),
      { title: "Payment provider", subtitle: "slow from 9:15", shape: "pill" },
    ];
  },
  monthlyCost,
  simulate(c) {
    const { timeout, retries, backoff, keys } = read(c);
    const slow = slowOutcome(timeout, retries, backoff);
    const points: SimPoint[] = [];
    let payments = 0;
    let failed = 0;
    let doubles = 0;
    let maxLoad = 0;
    let maxWait = 0;

    for (const t of timeline(MINUTES)) {
      const isSlow = t >= SLOW.start && t < SLOW.start + SLOW.minutes;
      const perMin = PAY_RPS * 60;
      // In normal times every call answers in 300 ms, well inside any timeout.
      const out = isSlow ? slow : { failed: 0, attempts: 1, worst: NORMAL_S, load: 1 };
      // Every attempt that timed out still charged; a retry without a key charges again.
      const dup = keys ? 0 : perMin * (out.attempts - 1);
      if (isSlow) {
        payments += perMin;
        failed += perMin * out.failed;
      }
      doubles += dup;
      maxLoad = Math.max(maxLoad, out.load);
      maxWait = Math.max(maxWait, out.worst);
      points.push({
        t,
        values: {
          failed: round(out.failed * 100, 2),
          load: round(out.load, 2),
          doubles: round(dup),
          wait: round(out.worst, 1),
        },
      });
    }

    const cost = monthlyCost(c);
    const failShare = payments ? failed / payments : 0;
    const checks = [
      {
        id: "doubles",
        label: "Nobody is charged twice",
        pass: doubles < 1,
        detail: doubles < 1 ? "no double charges" : `${round(doubles).toLocaleString("en-US")} double charges`,
      },
      {
        id: "success",
        label: `At least ${100 - FAIL_LIMIT * 100}% of payments succeed during the slowdown`,
        pass: failShare <= FAIL_LIMIT,
        detail: `${round((1 - failShare) * 100, 2)}% succeed`,
      },
      {
        id: "load",
        label: `The provider never gets more than ${LOAD_LIMIT}× its normal calls`,
        pass: maxLoad <= LOAD_LIMIT,
        detail: `peak ${round(maxLoad, 2)}×`,
      },
      {
        id: "wait",
        label: `Every shopper gets an answer within ${WAIT_LIMIT_S} seconds`,
        pass: maxWait <= WAIT_LIMIT_S,
        detail: `longest ${round(maxWait, 1)} s`,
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
    doubles:
      "A call that timed out may still have charged the card. When you try again, the provider has no way to tell it's the same order.",
    success: "Too many shoppers run out of attempts. Either more attempts end in time, or there are more of them.",
    load: "Retries add calls exactly when the provider is weakest, and they arrive in bunches. Look at how many you send and when.",
    wait: "Add up the worst case: every attempt runs to its timeout, plus the waits in between.",
    budget: "Something is oversized. Look for the cheapest setup that still passes every other check.",
  },
  spec: {
    know: [
      `Shoppers pay ${PAY_RPS} times a second. Normally every call to the provider answers in ${NORMAL_S * 1000} ms.`,
      `From 9:15 for ${SLOW.minutes} minutes the provider is slow: ${SLOW_ANSWERS[0].share * 100}% of calls answer in ${SLOW_ANSWERS[0].seconds} s, ${SLOW_ANSWERS[1].share * 100}% in ${SLOW_ANSWERS[1].seconds} s, and ${HANG_SHARE * 100}% never answer. Every call is a fresh draw.`,
      "A call that times out still goes through at the provider: the card is charged, you just never hear about it. Without an idempotency key every retry is a new charge; with one, the provider returns the first result instead.",
      `Exponential backoff waits ${BACKOFF_BASE_S} s before the first retry and doubles each time. Full jitter waits a random time between 0 and that.`,
      `Retries of shoppers who failed together arrive together. Calls to the provider peak at 1 + W × (extra attempts per payment), where W is ${WAVE.none} for retrying right away, ${WAVE.exponential} for exponential backoff (still in lockstep, just later) and ${WAVE.jitter} with jitter (spread out evenly).`,
      `The longest wait is a shopper whose every attempt runs to its timeout, plus the longest backoff between them. The checkout service costs ${money(SERVICE_COST)} a month, the key store ${money(KEY_STORE_COST)}.`,
    ],
    pass: [
      "Nobody is charged twice",
      `At least ${100 - FAIL_LIMIT * 100}% of payments succeed during the slowdown`,
      `The provider never gets more than ${LOAD_LIMIT}× its normal calls`,
      `Every shopper gets an answer within ${WAIT_LIMIT_S} seconds`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Timeouts, retries and backoff with jitter",
        url: "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/",
        note: "Why retries need limits, backoff and randomness.",
      },
      {
        title: "Idempotent requests",
        url: "https://docs.stripe.com/api/idempotent_requests",
        note: "How a payment API makes retrying the same charge safe.",
      },
    ],
  },
};
