import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const BASE_RPS = 2000;
const PEAK_RPS = 30_000;
const SALE = { start: 20, rise: 2, hold: 30, fall: 10 };
const BASE_ORDERS = 200;
const PEAK_ORDERS = 2400;
const RUSH = { start: 20, rise: 1, hold: 4, fall: 3 };
const MINUTES = 70;

const SERVER_RPS = 250;
const SERVER_MS = 60;
const SERVER_COST = 120;
const MAX_SERVERS = 200;
const COLD_BOOT_MIN = 4;
const WARM_BOOT_MIN = 1;
const WARM_POOL_COST = 60;
const PREWARM = { start: 10, end: 50 };
/** Scheduled options: servers asked for at 23:50. */
const SCHEDULES: Record<string, number> = { sched10: 10, sched25: 25, sched60: 60 };

const DB_ORDERS = 1200;
const QUEUE_COST = 40;

const CDNS: Record<string, { label: string; share: number; cost: number; detail: string }> = {
  none: { label: "None", share: 0, cost: 0, detail: "every request reaches the servers" },
  static: { label: "Images and scripts", share: 0.4, cost: 100, detail: "40% of requests" },
  pages: { label: "Catalog and product page shells too", share: 0.85, cost: 300, detail: "85% of requests · page shells cached, prices from an uncached price API" },
};

const LATENCY_LIMIT_MS = 250;
const ORDER_WAIT_LIMIT_MIN = 10;
const BUDGET = 700;
const LATENCY_CHART_CAP = 2000;
const WAIT_CHART_CAP = 60;

const requestsAt = (t: number) => BASE_RPS + (PEAK_RPS - BASE_RPS) * pulse(t, SALE.start, SALE.rise, SALE.hold, SALE.fall);
const ordersAt = (t: number) => BASE_ORDERS + (PEAK_ORDERS - BASE_ORDERS) * pulse(t, RUSH.start, RUSH.rise, RUSH.hold, RUSH.fall);

function read(c: BuildChoices) {
  const cdn = CDNS[String(c.cdn)] ?? CDNS.none;
  const target = Number(c.target) / 100 || 0.7;
  const min = Math.max(1, Math.round(Number(c.min) || 1));
  const prewarm = SCHEDULES[String(c.scaling)] ?? 0;
  const scaling = c.scaling === "warm" ? "warm" : prewarm ? "scheduled" : "reactive";
  const queue = c.orders === "queue";
  return { cdn, target, min, scaling, prewarm, queue };
}

function monthlyCost(c: BuildChoices): number {
  const { cdn, min, scaling, queue } = read(c);
  return min * SERVER_COST + cdn.cost + (scaling === "warm" ? WARM_POOL_COST : 0) + (queue ? QUEUE_COST : 0);
}

export const day10Build: BuildDef = {
  title: "Survive the midnight sale",
  story:
    "It's 23:40. At midnight the sale opens and traffic jumps from 2,000 to 30,000 requests a second in two minutes, with a rush of 2,400 orders a second in the first few minutes. Keep pages fast, lose no requests and no orders, and keep the monthly bill sane.",
  startClock: "23:40",
  event: { t: SALE.start, label: "Sale opens" },
  budget: BUDGET,
  knobs: [
    {
      id: "cdn",
      kind: "choice",
      label: "What the CDN caches",
      default: "static",
      options: Object.entries(CDNS).map(([id, d]) => ({ id, label: d.label, detail: `${d.detail}${d.cost ? ` · ${money(d.cost)}/mo` : ""}` })),
    },
    {
      id: "target",
      kind: "choice",
      label: "Autoscaling target",
      default: "90",
      options: [
        { id: "50", label: "50% busy", detail: "lots of headroom" },
        { id: "70", label: "70% busy", detail: "some headroom" },
        { id: "90", label: "90% busy", detail: "squeeze every server" },
      ],
    },
    {
      id: "min",
      kind: "count",
      label: "Minimum servers",
      detail: `always on, one per zone at least · ${money(SERVER_COST)}/mo each`,
      min: 3,
      max: 20,
      default: 3,
    },
    {
      id: "scaling",
      kind: "choice",
      label: "How new servers arrive",
      default: "reactive",
      options: [
        { id: "reactive", label: "On demand", detail: `boot from scratch in ${COLD_BOOT_MIN} min` },
        { id: "warm", label: "Warm pool", detail: `pre-booted, ready in ${WARM_BOOT_MIN} min · ${money(WARM_POOL_COST)}/mo` },
        ...Object.entries(SCHEDULES).map(([id, n]) => ({
          id,
          label: `${n} servers at 23:50`,
          detail: "scheduled, held until 00:30, on demand after · free",
        })),
      ],
    },
    {
      id: "orders",
      kind: "choice",
      label: "Orders",
      default: "sync",
      options: [
        { id: "sync", label: "Written during the request", detail: "checkout waits for the database" },
        { id: "queue", label: "Through a queue", detail: `stock reserved, \"order received\" at once, written in order · ${money(QUEUE_COST)}/mo` },
      ],
    },
  ],
  series: [
    { id: "latency", label: "Response time", unit: "ms", threshold: LATENCY_LIMIT_MS, max: LATENCY_CHART_CAP },
    { id: "servers", label: "Servers running", unit: "", max: MAX_SERVERS },
    { id: "wait", label: "Wait for an order placed now", unit: "min", threshold: ORDER_WAIT_LIMIT_MIN, max: WAIT_CHART_CAP },
  ],
  diagram(c) {
    const { cdn, target, min, scaling, prewarm, queue } = read(c);
    const scale = scaling === "scheduled" ? `${prewarm} at 23:50` : scaling === "warm" ? "warm pool" : "on demand";
    return [
      { title: "Shoppers", subtitle: "midnight sale", shape: "pill", edge: "HTTPS" },
      ...(cdn.share ? [{ title: "CDN", subtitle: `${Math.round(cdn.share * 100)}% served at the edge`, edge: "misses" }] : []),
      { title: "Web servers", subtitle: `${min}+ · target ${Math.round(target * 100)}% · ${scale}`, edge: queue ? "enqueue order" : "write order" },
      ...(queue ? [{ title: "Order queue", subtitle: "drained in order", shape: "queue" as const, edge: "write" }] : []),
      { title: "Orders database", subtitle: `${DB_ORDERS.toLocaleString("en-US")} orders/s`, shape: "db" },
    ];
  },
  monthlyCost,
  simulate(c) {
    const { cdn, target, min, scaling, prewarm, queue } = read(c);
    const boot = scaling === "warm" ? WARM_BOOT_MIN : COLD_BOOT_MIN;
    const points: SimPoint[] = [];
    let running = min;
    const pending: Array<{ at: number; n: number }> = [];
    let lastLoad = requestsAt(0) * (1 - cdn.share);
    let maxLatency = 0;
    let worstAt = 0;
    let dropped = 0;
    let total = 0;
    let backlog = 0;
    let lostOrders = 0;
    let maxWait = 0;

    for (const t of timeline(MINUTES)) {
      // Servers launched earlier finish booting.
      for (const p of pending) if (p.at === t) running += p.n;
      const booting = pending.filter((p) => p.at > t).reduce((s, p) => s + p.n, 0);

      // The autoscaler sees last minute's load; a schedule sets a floor.
      let want = Math.max(min, Math.ceil(lastLoad / (SERVER_RPS * target)));
      if (scaling === "scheduled" && t >= PREWARM.start && t < PREWARM.end) want = Math.max(want, prewarm);
      want = Math.min(MAX_SERVERS, want);
      if (want > running + booting) pending.push({ at: t + boot, n: want - running - booting });
      else if (want < running) running = Math.max(want, min);

      const load = requestsAt(t) * (1 - cdn.share);
      const p = pool(load, SERVER_RPS, running, SERVER_MS);
      total += requestsAt(t) * 60;
      dropped += p.dropped * 60;
      if (p.latencyMs > maxLatency) {
        maxLatency = p.latencyMs;
        worstAt = t;
      }
      lastLoad = load;

      // Orders: the database writes 1,200 a second. In the request, the rest fail; in a queue, they wait.
      const orders = ordersAt(t);
      if (queue) {
        backlog = Math.max(0, backlog + (orders - DB_ORDERS) * 60);
      } else {
        lostOrders += Math.max(0, orders - DB_ORDERS) * 60;
      }
      const wait = backlog / DB_ORDERS / 60;
      maxWait = Math.max(maxWait, wait);

      points.push({
        t,
        values: {
          latency: round(Math.min(p.latencyMs, LATENCY_CHART_CAP)),
          servers: running,
          wait: round(Math.min(wait, WAIT_CHART_CAP), 1),
        },
      });
    }

    const cost = monthlyCost(c);
    const clock = (t: number) => {
      const m = (23 * 60 + 40 + t) % (24 * 60);
      return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
    };
    const checks = [
      {
        id: "latency",
        label: `Responses stay under ${LATENCY_LIMIT_MS} ms`,
        pass: maxLatency <= LATENCY_LIMIT_MS,
        detail: `${round(Math.min(maxLatency, 99_999))} ms at worst, at ${clock(worstAt)}`,
      },
      {
        id: "dropped",
        label: "No request is turned away",
        pass: dropped < 1,
        detail: dropped < 1 ? "none dropped" : `${round((dropped / total) * 100, 1)}% dropped`,
      },
      {
        id: "orders",
        label: `Every order is saved within ${ORDER_WAIT_LIMIT_MIN} minutes`,
        pass: lostOrders < 1 && maxWait <= ORDER_WAIT_LIMIT_MIN,
        detail:
          lostOrders >= 1
            ? `${Math.round(lostOrders).toLocaleString("en-US")} checkouts failed`
            : `longest wait ${round(maxWait, 1)} min`,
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
    latency:
      "Look at when it's slow. If it's the first minutes after midnight, servers are still booting: the autoscaler only reacts to load it has already seen. You know when the sale starts.",
    dropped: "Count what reaches the servers at the peak and how many servers that takes. Every request the CDN answers is one you don't need a server for.",
    orders: "The database writes 1,200 orders a second and the rush is twice that. Something has to hold the rest instead of failing them.",
    budget: "Servers that are always on cost every day of the month. Pay for the peak only during the peak.",
  },
  spec: {
    know: [
      `Requests: ${BASE_RPS.toLocaleString("en-US")} a second before midnight, up to ${PEAK_RPS.toLocaleString("en-US")} within ${SALE.rise} minutes of 00:00, held for ${SALE.hold} minutes, then easing off over ${SALE.fall}.`,
      `Orders: ${BASE_ORDERS} a second, rushing to ${PEAK_ORDERS.toLocaleString("en-US")} a second for the first ${RUSH.hold} minutes after midnight, back to normal ${RUSH.fall} minutes later. The database writes ${DB_ORDERS.toLocaleString("en-US")} orders a second.`,
      `The CDN answers 40% of requests with images and scripts (${money(CDNS.static.cost)}/mo), or 85% with catalog and product page shells too (${money(CDNS.pages.cost)}/mo). Prices are never cached: each page fetches them from a small price API on the web servers, and those calls are part of the 15% that reach you — so the sale prices are right from 00:00 and the hit rate doesn't dip.`,
      `A web server handles ${SERVER_RPS} requests a second at ${SERVER_MS} ms when not too busy; response time stays close to that until about 70% busy, then climbs (about 3× at 80%, 8× at 90%), and requests beyond capacity are dropped. Each always-on server costs ${money(SERVER_COST)} a month; servers are spread evenly over three availability zones, so the minimum is 3 (one per zone).`,
      `Every minute the autoscaler looks at last minute's load and asks for enough servers to sit at the target. New servers boot in ${COLD_BOOT_MIN} minutes, or ${WARM_BOOT_MIN} from a warm pool (${money(WARM_POOL_COST)}/mo). It never drops below the minimum or goes above ${MAX_SERVERS}.`,
      `A scheduled action at 23:50 asks for ${Object.values(SCHEDULES).join(", ")} servers (your pick), booting in ${COLD_BOOT_MIN} minutes, and holds that floor until 00:30; the autoscaler can still add more. One night a year costs next to nothing.`,
      `Orders written during the request fail when the database is full. Through a queue (${money(QUEUE_COST)}/mo) checkout still reserves stock synchronously in a fast per-product counter (so nothing is oversold), tells the shopper \"order received, confirming\", and the order is written and charged in order — a payment that fails later gets a follow-up email.`,
    ],
    pass: [
      `Responses stay under ${LATENCY_LIMIT_MS} ms`,
      "No request is turned away",
      `Every order is saved within ${ORDER_WAIT_LIMIT_MIN} minutes`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Scheduled scaling",
        url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-scheduled-scaling.html",
        note: "Scale ahead of a load you know is coming, instead of chasing it.",
      },
      {
        title: "Queue-based load leveling",
        url: "https://learn.microsoft.com/en-us/azure/architecture/patterns/queue-based-load-leveling",
        note: "Let a queue absorb a burst the database can't take at once.",
      },
    ],
  },
};
