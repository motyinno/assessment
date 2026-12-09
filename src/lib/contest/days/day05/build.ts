import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const MINUTES = 30;
const PUSH_AT = 5;
const CAMPAIGN = 3_000_000;
const TRANS_RPS = 50;
const PROVIDER_LIMIT = 5000;

const SENDER_RPS = 1000;
/** Uncapped senders flush in batches: for seconds at a time they run this much over their average. */
const BURST = 1.5;
const TRANS_SENDER_MS = 200;

const SENDER_COST = 90;
const QUEUE_COST = 30;

const TRANS_LIMIT_S = 10;
const CAMPAIGN_LIMIT_MIN = 15;
const BUDGET = 600;
/** Chart cap for the transactional delay, in seconds. */
const DELAY_CHART_CAP = 120;

const CAPS = ["none", "3000", "4500", "5000", "6000"] as const;

function read(c: BuildChoices) {
  const separate = c.queues === "separate";
  const senders = Math.min(12, Math.max(1, Math.round(Number(c.senders) || 1)));
  const capId = CAPS.includes(String(c.cap) as (typeof CAPS)[number]) ? String(c.cap) : "none";
  const cap = capId === "none" ? null : Number(capId);
  return { separate, senders, cap };
}

function monthlyCost(c: BuildChoices): number {
  const { separate, senders } = read(c);
  return senders * SENDER_COST + (separate ? 2 * QUEUE_COST + SENDER_COST : QUEUE_COST);
}

/** Average and peak per-second rate of a group of senders with an optional shared cap. */
function senderRates(senders: number, cap: number | null) {
  const raw = senders * SENDER_RPS;
  if (cap === null) return { avg: raw, peak: raw * BURST };
  return { avg: Math.min(raw, cap), peak: Math.min(raw * BURST, cap) };
}

export const day05Build: BuildDef = {
  title: "Send the 10:00 push",
  story:
    "At 10:00 Tom's \"Twelve days of deals\" push goes to all 3 million users. Password resets and order updates keep flowing through the same push provider, and they must still arrive within 10 seconds. Get the campaign out within 15 minutes without the provider ever answering 429.",
  startClock: "9:55",
  event: { t: PUSH_AT, label: "Campaign fans out" },
  budget: BUDGET,
  knobs: [
    {
      id: "queues",
      kind: "choice",
      label: "Queues",
      default: "shared",
      options: [
        { id: "shared", label: "One queue for everything", detail: `campaign and password resets wait in one line · ${money(QUEUE_COST)}/mo` },
        {
          id: "separate",
          label: "Transactional and bulk apart",
          detail: `two queues + a dedicated transactional sender · ${money(2 * QUEUE_COST + SENDER_COST)}/mo`,
        },
      ],
    },
    {
      id: "senders",
      kind: "count",
      label: "Bulk senders",
      detail: `${SENDER_RPS.toLocaleString("en-US")} pushes/s each · ${money(SENDER_COST)}/mo`,
      min: 1,
      max: 12,
      default: 2,
    },
    {
      id: "cap",
      kind: "choice",
      label: "Shared send-rate cap",
      default: "none",
      options: [
        { id: "none", label: "No cap", detail: "senders go as fast as they can" },
        { id: "3000", label: "3,000 / s", detail: "token bucket shared by all senders" },
        { id: "4500", label: "4,500 / s", detail: "token bucket shared by all senders" },
        { id: "5000", label: "5,000 / s", detail: "exactly the provider's limit" },
        { id: "6000", label: "6,000 / s", detail: "token bucket shared by all senders" },
      ],
    },
  ],
  series: [
    { id: "trans", label: "Password reset delay", unit: "s", threshold: TRANS_LIMIT_S, max: DELAY_CHART_CAP },
    { id: "rate", label: "Peak rate at the provider", unit: "/s", threshold: PROVIDER_LIMIT, max: 10000 },
    { id: "sent", label: "Campaign sent", unit: "%", max: 100 },
  ],
  diagram(c) {
    const { separate, senders, cap } = read(c);
    const capText = cap ? `capped at ${cap.toLocaleString("en-US")}/s` : "no cap";
    return [
      {
        title: "Fan-out job",
        subtitle: separate ? "3M campaign pushes · resets go to their own queue" : "3M campaign pushes + resets",
        shape: "pill",
        edge: "enqueue",
      },
      { title: separate ? "Bulk queue" : "Push queue", subtitle: separate ? "campaign only" : "everything, first in first out", shape: "queue", edge: "pull" },
      { title: "Senders", subtitle: `${senders} × ${SENDER_RPS.toLocaleString("en-US")}/s · ${capText}`, edge: "send" },
      { title: "Push provider", subtitle: `${PROVIDER_LIMIT.toLocaleString("en-US")}/s limit`, shape: "pill" },
    ];
  },
  monthlyCost,
  simulate(c) {
    const { separate, senders, cap } = read(c);
    const bulk = senderRates(senders, cap);
    const points: SimPoint[] = [];
    let backlog = 0;
    let doneAt: number | null = null;
    let maxTrans = 0;
    let maxRate = 0;
    let rejected = 0;

    for (const t of timeline(MINUTES)) {
      if (t === PUSH_AT) backlog += CAMPAIGN;
      const sending = backlog > 0;

      // In the shared queue the senders also carry the resets, and a reset
      // waits behind everything queued before it.
      const campaignRate = separate ? bulk.avg : Math.max(0, bulk.avg - TRANS_RPS);
      const transDelay = separate ? TRANS_SENDER_MS / 1000 : sending ? backlog / Math.max(1, campaignRate) : 0;
      const peak = sending ? (separate ? bulk.peak + TRANS_RPS : bulk.peak) : TRANS_RPS;

      let sendSeconds = 0;
      if (sending) {
        const drained = Math.min(backlog, campaignRate * 60);
        sendSeconds = campaignRate > 0 ? drained / campaignRate : 0;
        backlog -= drained;
      }
      // Bursts above the limit come back as 429s — about half the time spent
      // sending. The senders back off and re-queue them: nothing is lost, but
      // each one costs another trip through the queue.
      if (peak > PROVIDER_LIMIT) {
        const bounced = ((peak - PROVIDER_LIMIT) * sendSeconds) / 2;
        rejected += bounced;
        backlog += bounced;
      }
      if (sending && backlog <= 0 && doneAt === null) doneAt = t + sendSeconds / 60;

      maxTrans = Math.max(maxTrans, transDelay);
      maxRate = Math.max(maxRate, peak);
      points.push({
        t,
        values: {
          trans: round(Math.min(transDelay, DELAY_CHART_CAP), 1),
          rate: round(peak),
          sent: t < PUSH_AT ? 0 : round(((CAMPAIGN - backlog) / CAMPAIGN) * 100, 1),
        },
      });
    }

    const cost = monthlyCost(c);
    const minutes = doneAt === null ? null : doneAt - PUSH_AT;
    const checks = [
      {
        id: "trans",
        label: `Password resets arrive within ${TRANS_LIMIT_S} seconds`,
        pass: maxTrans <= TRANS_LIMIT_S,
        detail: `slowest ${maxTrans >= 60 ? `${round(maxTrans / 60, 1)} min` : `${round(maxTrans, 1)} s`}`,
      },
      {
        id: "campaign",
        label: `The campaign is out within ${CAMPAIGN_LIMIT_MIN} minutes`,
        pass: minutes !== null && minutes <= CAMPAIGN_LIMIT_MIN,
        detail: minutes === null ? `not done by ${MINUTES - PUSH_AT} min` : `done in ${round(minutes, 1)} min`,
      },
      {
        id: "throttled",
        label: "The provider never answers 429",
        pass: rejected < 1,
        detail: rejected < 1 ? `peak ${round(maxRate).toLocaleString("en-US")}/s` : `${round(rejected).toLocaleString("en-US")} pushes bounced and re-sent`,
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
    trans:
      "A password reset joins the line behind millions of campaign pushes. Faster senders shorten the line, but not to seconds. Urgent messages need a line of their own.",
    campaign: "The senders don't move 3 million pushes in 15 minutes. Work out the rate you need, then check what actually reaches the provider.",
    throttled:
      "Something goes over 5,000 a second at the provider. Uncapped senders burst above their average, and the campaign isn't the only traffic there. Every bounced push has to be sent again.",
    budget: "Something is oversized. Look for the cheapest setup that still passes every other check.",
  },
  spec: {
    know: [
      `At 10:00 a fan-out job puts ${CAMPAIGN.toLocaleString("en-US")} campaign pushes in the queue at once. Password resets and order updates keep arriving at ${TRANS_RPS} a second all the time.`,
      `The push provider accepts ${PROVIDER_LIMIT.toLocaleString("en-US")} pushes a second from your account. Anything above that, in any second, is answered with 429. Its limit counts every push, transactional ones included.`,
      `A sender delivers ${SENDER_RPS.toLocaleString("en-US")} pushes a second on average for ${money(SENDER_COST)} a month. Without a cap it pulls batches and flushes them at once, so for seconds at a time it runs at ${BURST}× its average. Senders are over the limit about half the time they're sending, and everything above the limit in those seconds comes back as 429. A 429 isn't a loss: the sender backs off and puts the push back in the queue, which wastes quota and time — and a provider that keeps seeing 429s may throttle the account harder.`,
      "A shared cap is a token bucket all senders draw from: in no second do they send more than the cap, together.",
      "Here, in the two-queue mode, the cap covers only the bulk senders (with one shared queue the resets go through the same capped senders), so you leave room under the limit for resets yourself. A common real design is one limiter for all traffic that hands tokens to transactional pushes first; it teaches the same thing.",
      `One queue for everything costs ${money(QUEUE_COST)} a month; first in, first out, so a reset waits for everything queued before it. Keeping them apart costs two queues and one dedicated transactional sender (${money(2 * QUEUE_COST + SENDER_COST)} a month), which delivers a reset in ${TRANS_SENDER_MS} ms and sends outside the cap.`,
    ],
    pass: [
      `Password resets arrive within ${TRANS_LIMIT_S} seconds`,
      `The campaign is out within ${CAMPAIGN_LIMIT_MIN} minutes`,
      "The provider never answers 429",
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Priority queue pattern",
        url: "https://learn.microsoft.com/en-us/azure/architecture/patterns/priority-queue",
        note: "Why urgent messages get their own queue and their own consumers.",
      },
      {
        title: "Rate limiting pattern",
        url: "https://learn.microsoft.com/en-us/azure/architecture/patterns/rate-limiting-pattern",
        note: "Throttle yourself before a downstream service throttles you.",
      },
    ],
  },
};
