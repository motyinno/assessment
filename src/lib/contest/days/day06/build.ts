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

const TIMEOUTS = [1, 2, 3, 4, 5];
const BACKOFF_BASE_S = 2;
/** At 9:15 a blip resets every open connection: this many calls fail at the same instant. */
const BLIP_CALLS = 40;

const SERVICE_COST = 300;
const KEY_STORE_COST = 60;

const FAIL_LIMIT = 0.01;
const LOAD_LIMIT = 2.5;
const WAIT_LIMIT_S = 20;
const BUDGET = 400;

type Backoff = "none" | "exponential" | "jitter";

function read(c: BuildChoices) {
  const t = Number(c.timeout);
  /** null: no timeout at all — a call that never answers is waited on forever. */
  const timeout: number | null = TIMEOUTS.includes(t) ? t : null;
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

function slowOutcome(timeout: number | null, retries: number, backoff: Backoff) {
  if (timeout === null) {
    // Nothing ever times out, so nothing is retried: hung calls just hang.
    return { p: HANG_SHARE, failed: HANG_SHARE, attempts: 1, worst: Infinity, load: 1, blipLoad: 1 };
  }
  // Share of attempts that get no answer within the timeout.
  const p = HANG_SHARE + SLOW_ANSWERS.filter((a) => a.seconds > timeout).reduce((s, a) => s + a.share, 0);
  const failed = p ** (retries + 1);
  let attempts = 0;
  for (let k = 0; k <= retries; k++) attempts += p ** k;
  let worst = (retries + 1) * timeout;
  for (let k = 1; k <= retries; k++) worst += delayBefore(backoff, k);
  // Steady load: every payment's own attempts, failing independently.
  const load = attempts;
  // The blip's calls all retry. In lockstep (right away, or after the same
  // backoff) they land in one second; full jitter spreads them over the
  // first backoff window.
  const spread = backoff === "jitter" ? BACKOFF_BASE_S : 1;
  const blipLoad = attempts + (retries > 0 ? BLIP_CALLS / PAY_RPS / spread : 0);
  return { p, failed, attempts, worst, load, blipLoad };
}

export const day06Build: BuildDef = {
  title: "Stop the double charges",
  story:
    "At 9:15 the payment provider slows down for ten minutes: calls that took 300 ms now take seconds, and some never answer at all. Get almost every shopper a clear answer, never charge anyone twice, don't pile extra load on a provider that's already struggling, and answer every shopper within 20 seconds.",
  startClock: "9:00",
  event: { t: SLOW.start, label: "Provider slows down" },
  budget: BUDGET,
  knobs: [
    {
      id: "timeout",
      kind: "choice",
      label: "Timeout per call",
      default: "none",
      options: [
        { id: "none", label: "None", detail: "the HTTP client's default — many never time out, or wait minutes" },
        ...TIMEOUTS.map((s) => ({ id: String(s), label: `${s} s`, detail: "then give up on this attempt" })),
      ],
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
        { id: "exponential", label: "Exponential backoff", detail: `${BACKOFF_BASE_S} s, then 4 s, 8 s…` },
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
        { id: "on", label: "One key per payment attempt", detail: `sent with every attempt · key store ${money(KEY_STORE_COST)}/mo` },
      ],
    },
  ],
  series: [
    { id: "failed", label: "No answer (pending)", unit: "%", threshold: FAIL_LIMIT * 100, max: 30 },
    { id: "load", label: "Calls to the provider, busiest second", unit: "× normal", threshold: LOAD_LIMIT, max: 6 },
    { id: "doubles", label: "Double charges", unit: "/min", threshold: 0 },
    { id: "wait", label: "Longest checkout wait", unit: "s", threshold: WAIT_LIMIT_S, max: 40 },
  ],
  diagram(c) {
    const { timeout, retries, backoff, keys } = read(c);
    const policy = retries && timeout !== null
      ? `${retries} ${retries === 1 ? "retry" : "retries"} · ${backoff === "none" ? "right away" : backoff === "jitter" ? "backoff + jitter" : "backoff"}`
      : "no retries";
    return [
      { title: "Shopper", subtitle: "clicks Pay", shape: "pill", edge: "POST" },
      { title: "Checkout", subtitle: `${timeout === null ? "no timeout" : `timeout ${timeout} s`} · ${policy}`, edge: keys ? "charge + key" : "charge" },
      ...(keys ? [{ title: "Key store", subtitle: "attempt id → result", shape: "db" as const, edge: "charge" }] : []),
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
      const out = isSlow ? { ...slow, load: t === SLOW.start ? slow.blipLoad : slow.load } : { failed: 0, attempts: 1, worst: NORMAL_S, load: 1 };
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
          wait: round(Math.min(out.worst, 40), 1),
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
        label: `At least ${100 - FAIL_LIMIT * 100}% of payments get an answer during the slowdown`,
        pass: failShare <= FAIL_LIMIT,
        detail: `${round((1 - failShare) * 100, 2)}% answered`,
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
        detail: Number.isFinite(maxWait) ? `longest ${round(maxWait, 1)} s` : "some wait forever",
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
      "A call that timed out may still have charged the card. When you try again, the provider has no way to tell it's the same payment.",
    success:
      "Too many payments end without an answer. They aren't lost — a webhook settles them later — but the shopper is left hanging. Either more attempts end in time, or there are more of them.",
    load: "Retries add calls exactly when the provider is weakest. Look at how many you send, and at 9:15, when 40 calls fail at the same instant, at when they come back.",
    wait: "Add up the worst case: every attempt runs to its timeout, plus the waits in between.",
    budget: "Something is oversized. Look for the cheapest setup that still passes every other check.",
  },
  spec: {
    know: [
      `Shoppers pay ${PAY_RPS} times a second. Normally every call to the provider answers in ${NORMAL_S * 1000} ms.`,
      `From 9:15 for ${SLOW.minutes} minutes the provider is slow: ${SLOW_ANSWERS[0].share * 100}% of calls answer in ${SLOW_ANSWERS[0].seconds} s, ${SLOW_ANSWERS[1].share * 100}% in ${SLOW_ANSWERS[1].seconds} s, and ${HANG_SHARE * 100}% never answer. Apart from the blip below, each call is an independent draw.`,
      "A call that times out still goes through at the provider: the card is charged, you just never hear about it. (A simplification: in reality the outcome is unknown — it may or may not have charged.) Without an idempotency key every retry is a new charge; with one, the provider returns the first result instead.",
      "A payment whose every attempt timed out is pending: the card may well be charged, and the provider's webhook or a status check settles it later. The checkout shows \"confirming your payment\" instead of a result. With no timeout at all a hung call is never retried and the shopper waits forever.",
      `Exponential backoff waits ${BACKOFF_BASE_S} s before the first retry and doubles each time. Full jitter waits a random time between 0 and that.`,
      `At 9:15 the slowdown starts with a blip that resets every open connection: ${BLIP_CALLS} calls fail at the same instant. Their retries arrive together — right away, or all after the same backoff — and land in one second, on top of the normal ${PAY_RPS}. Full jitter spreads them over the ${BACKOFF_BASE_S} s window. Load is counted in the busiest second. (A real fleet would see thousands of calls fail together; ${BLIP_CALLS} keeps the chart readable.)`,
      `Timeouts run from 1 to 5 s, or there is none (many HTTP clients — axios, Go's http.Client — never time out by default, and Node's fetch waits about 5 minutes). The longest wait is a shopper whose every attempt runs to its timeout, plus the longest backoff between them. The checkout service costs ${money(SERVICE_COST)} a month, the key store ${money(KEY_STORE_COST)}.`,
    ],
    pass: [
      "Nobody is charged twice",
      `At least ${100 - FAIL_LIMIT * 100}% of payments get an answer during the slowdown`,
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
