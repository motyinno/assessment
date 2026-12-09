import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day10Quiz: Question[] = [
  {
    id: "servers",
    kind: "estimate",
    prompt:
      "30,000 requests a second at the peak, the CDN answers 85% of them, and a server handles 250 a second. You want servers at most 80% busy. How many servers do you need?",
    unit: "servers",
    answer: (30_000 * 0.15) / (250 * 0.8),
    tolerance: 0.15,
    placeholder: "e.g. 50",
    helpers: [{ label: "percent → share", op: "÷", value: 100 }],
    explanation:
      "Only 15% reach you: 4,500 a second. At 200 a server (80% of 250) that's 22.5, so 23 servers. Without the CDN it would be 150 — the cheapest server is the one a cache made unnecessary.",
  },
  {
    id: "order-backlog",
    kind: "estimate",
    prompt:
      "Orders rush in at 2,400 a second for 4 minutes, and the database writes 1,200 a second. How many orders are waiting in the queue when the rush ends?",
    unit: "orders",
    answer: (2400 - 1200) * 4 * 60,
    tolerance: 0.15,
    placeholder: "e.g. 100000",
    helpers: [{ label: "minutes → seconds", op: "×", value: 60 }],
    explanation:
      "The queue grows by 1,200 a second for 240 seconds: 288,000 orders. The last rush order waits 288,000 ÷ 1,200 = 4 minutes; with 200 a second still arriving, the queue itself is empty about 288,000 ÷ 1,000 ≈ 5 minutes after the rush. No checkout fails — but the shopper sees \"order received, confirming\", not \"confirmed\": stock is reserved synchronously at checkout so nothing is oversold, and a payment can still fail later and needs a follow-up email.",
  },
  {
    id: "autoscale",
    kind: "choice",
    prompt: "Why can't reactive autoscaling alone handle traffic that jumps fifteenfold in two minutes?",
    options: [
      {
        id: "a",
        text: "Autoscalers can't add more than a few servers at a time",
        why: "Most can ask for dozens at once. The problem is time, not count.",
      },
      {
        id: "b",
        text: "It reacts to load it has already seen, and new servers take minutes to boot",
        why: "Right. Metrics lag a minute, boot takes four, so the spike lands on yesterday's fleet. For a cliff you know about, scale on a schedule before it.",
      },
      {
        id: "c",
        text: "CPU is the wrong metric to scale on",
        why: "Requests per server can react a little sooner, but any reactive metric still waits for the load to arrive.",
      },
      {
        id: "d",
        text: "Scaling out makes each server slower",
        why: "More servers share the load; each gets less busy, not slower.",
      },
    ],
    correct: "b",
    explanation:
      "Reactive scaling follows gentle curves. Known events — a sale, a broadcast, a countdown — call for scheduled scaling ahead of time, with reactive scaling on top for whatever you didn't predict.",
  },
  {
    id: "az-loss",
    kind: "choice",
    prompt:
      "Your servers are spread evenly over three availability zones and sit at 75% busy at the peak. One zone goes dark at 00:10. What happens?",
    options: [
      {
        id: "a",
        text: "Nothing — the load balancer moves traffic to the other two zones",
        why: "It does move the traffic, but two zones now carry three zones' load: 75% × 3/2 ≈ 113%. They overflow.",
      },
      {
        id: "b",
        text: "The remaining servers go past 100% and drop requests until new ones boot",
        why: "Right. To survive a zone loss without dropping, run at most about 2/3 of capacity per zone at the peak — or pre-scale past it for the event.",
      },
      {
        id: "c",
        text: "A third of shoppers get errors, the rest are fine",
        why: "The load balancer stops sending to the dead zone, so the remaining zones get everyone — the overload hits all shoppers.",
      },
      {
        id: "d",
        text: "The database fails over, so orders are lost",
        why: "A multi-zone database usually fails over to a replica within a minute or two, and queued orders wait rather than vanish.",
      },
    ],
    correct: "b",
    explanation:
      "N+1 thinking: with three zones, each must be able to take half the load. That's the headroom you pay for so a zone outage is a non-event.",
  },
  {
    id: "retries",
    kind: "choice",
    prompt: "At 00:01 checkouts start timing out, and every client retries at once, immediately, three times. What's the best change?",
    options: [
      {
        id: "a",
        text: "Retry more times so fewer checkouts fail",
        why: "Each retry is new load on a system that's already full. Three instant retries can quadruple the traffic.",
      },
      {
        id: "b",
        text: "Retry with exponential backoff and jitter, behind a rate limit",
        why: "Right. Backoff spreads retries out, jitter stops them arriving in waves, and a rate limit keeps the total within what the backend can take.",
      },
      {
        id: "c",
        text: "Turn retries off everywhere",
        why: "Then every blip becomes a lost sale. Retries are fine when they're spaced out and bounded.",
      },
      {
        id: "d",
        text: "Add a read replica",
        why: "Replicas help reads. Checkouts are writes, and the retry storm is the real problem.",
      },
    ],
    correct: "b",
    explanation:
      "A retry storm turns a small overload into a big one. Bounded retries with backoff and jitter — and a circuit breaker when the backend is clearly down — let it recover.",
  },
  {
    id: "season",
    kind: "matching",
    prompt: "Match each tool from this season to the midnight problem it solves.",
    left: [
      { id: "cdn", text: "CDN cache" },
      { id: "queue", text: "Order queue" },
      { id: "schedule", text: "Scheduled scaling" },
      { id: "breaker", text: "Circuit breaker" },
      { id: "limit", text: "Rate limit" },
    ],
    right: [
      { id: "edge", text: "Product pages that are the same for every shopper" },
      { id: "burst", text: "More orders a second than the database can write" },
      { id: "boot", text: "Servers that take 4 minutes to boot" },
      { id: "hang", text: "A side service that starts hanging under load" },
      { id: "bots", text: "One script hammering checkout 500 times a second" },
    ],
    pairs: { cdn: "edge", queue: "burst", schedule: "boot", breaker: "hang", limit: "bots" },
    explanation:
      "None of them is enough alone: the cache shrinks the load, scheduling gets servers there in time, the queue soaks up the order burst, and limits and breakers keep one bad actor or one bad dependency from taking everything down.",
  },
];
