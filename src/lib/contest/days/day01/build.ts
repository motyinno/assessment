import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const BASE_RPS = 40;
const PEAK_RPS = 400;
const SPIKE = { start: 10, rise: 5, hold: 15, fall: 10 };
const MINUTES = 60;

const API_COST = 106;
const API_ASYNC_RPS = 250;
const API_ASYNC_MS = 60;
const API_SYNC_RPS = 25;
const API_SYNC_MS = 460;

const WORKER_COST = 38;
const WORKER_RPS = 20;
const QUEUE_COST = 20;

const LATENCY_LIMIT_MS = 300;
const DELAY_LIMIT_MIN = 5;
const BUSY_LIMIT = 0.8;
const BUDGET = 1000;
/** Chart cap for "never" (no workers at all). */
const DELAY_CHART_CAP = 30;

const uploadsAt = (t: number) => BASE_RPS + (PEAK_RPS - BASE_RPS) * pulse(t, SPIKE.start, SPIKE.rise, SPIKE.hold, SPIKE.fall);

function read(c: BuildChoices) {
  const async = c.thumbs !== "inline";
  const api = Math.max(1, Math.round(Number(c.api) || 1));
  const workers = async ? Math.max(0, Math.round(Number(c.workers) || 0)) : 0;
  return { async, api, workers };
}

function monthlyCost(c: BuildChoices): number {
  const { async, api, workers } = read(c);
  return api * API_COST + (async ? QUEUE_COST + workers * WORKER_COST : 0);
}

export const day01Build: BuildDef = {
  title: "Survive Maker Week",
  story:
    "At 9:10 Tom opens Maker Week and makers' photo uploads jump tenfold for about half an hour. Every upload needs three thumbnails. Keep uploads fast, get every thumbnail out within 5 minutes, and stay on budget.",
  startClock: "9:00",
  event: { t: SPIKE.start, label: "Maker Week opens" },
  budget: BUDGET,
  knobs: [
    {
      id: "thumbs",
      kind: "choice",
      label: "Thumbnails are made",
      default: "inline",
      options: [
        { id: "inline", label: "In the upload request", detail: "the user waits for all three sizes" },
        { id: "queue", label: "By workers, from a queue", detail: `upload returns at once · queue ${money(QUEUE_COST)}/mo` },
      ],
    },
    {
      id: "api",
      kind: "count",
      label: "API servers",
      detail: `${money(API_COST)}/mo each`,
      min: 1,
      max: 30,
      default: 4,
    },
    {
      id: "workers",
      kind: "count",
      label: "Thumbnail workers",
      detail: `${WORKER_RPS} images/s each · ${money(WORKER_COST)}/mo`,
      min: 0,
      max: 30,
      default: 0,
      visible: (c) => c.thumbs !== "inline",
    },
  ],
  series: [
    { id: "latency", label: "Upload response time", unit: "ms", threshold: LATENCY_LIMIT_MS, max: 600 },
    { id: "delay", label: "Thumbnail delay", unit: "min", threshold: DELAY_LIMIT_MIN, max: 15 },
    { id: "busy", label: "API servers busy", unit: "%", threshold: BUSY_LIMIT * 100, max: 100 },
  ],
  diagram(c) {
    const { async, api, workers } = read(c);
    if (!async) {
      return [
        { title: "Makers", subtitle: "upload a photo", shape: "pill", edge: "POST" },
        { title: "API servers", subtitle: `${api} × ${API_SYNC_RPS}/s · resize inline`, edge: "save" },
        { title: "Object storage", subtitle: "original + 3 sizes", shape: "db" },
      ];
    }
    return [
      { title: "Makers", subtitle: "upload a photo", shape: "pill", edge: "POST" },
      { title: "API servers", subtitle: `${api} × ${API_ASYNC_RPS}/s`, edge: "job" },
      { title: "Queue", subtitle: "resize jobs", shape: "queue", edge: "pull" },
      { title: "Workers", subtitle: workers ? `${workers} × ${WORKER_RPS}/s` : "none yet", edge: "save" },
      { title: "Object storage", subtitle: "original + 3 sizes", shape: "db" },
    ];
  },
  monthlyCost,
  simulate(c) {
    const { async, api, workers } = read(c);
    const workerRps = workers * WORKER_RPS;
    const points: SimPoint[] = [];
    let backlog = 0;
    let dropped = 0;
    let total = 0;
    let maxLatency = 0;
    let maxDelay = 0;
    let maxBusy = 0;

    for (const t of timeline(MINUTES)) {
      const load = uploadsAt(t);
      const p = async ? pool(load, API_ASYNC_RPS, api, API_ASYNC_MS) : pool(load, API_SYNC_RPS, api, API_SYNC_MS);
      total += load * 60;
      dropped += p.dropped * 60;

      let delayMin = 0;
      if (async) {
        // Jobs that arrived this minute minus what workers clear; a minute
        // of backlog is waited out at the workers' pace.
        backlog = Math.max(0, backlog + (p.served - workerRps) * 60);
        delayMin = workerRps > 0 ? backlog / workerRps / 60 : backlog > 0 ? Infinity : 0;
      }

      const latency = p.served > 0 ? p.latencyMs : 0;
      maxLatency = Math.max(maxLatency, latency);
      maxDelay = Math.max(maxDelay, delayMin);
      maxBusy = Math.max(maxBusy, p.busy);
      points.push({
        t,
        values: {
          latency: round(Math.min(latency, 5000)),
          delay: round(Math.min(delayMin, DELAY_CHART_CAP), 2),
          busy: round(p.busy * 100, 1),
        },
      });
    }

    const cost = monthlyCost(c);
    const droppedShare = total ? dropped / total : 0;
    const checks = [
      {
        id: "latency",
        label: `Uploads answer within ${LATENCY_LIMIT_MS} ms`,
        pass: maxLatency <= LATENCY_LIMIT_MS,
        detail: `slowest ${Number.isFinite(maxLatency) ? round(maxLatency) : "∞"} ms`,
      },
      {
        id: "dropped",
        label: "No upload is turned away",
        pass: dropped < 1,
        detail: dropped < 1 ? "none lost" : `${round(droppedShare * 100, 1)}% turned away`,
      },
      {
        id: "delay",
        label: `Every thumbnail is ready within ${DELAY_LIMIT_MIN} minutes`,
        pass: maxDelay <= DELAY_LIMIT_MIN,
        detail: Number.isFinite(maxDelay) ? `longest wait ${round(maxDelay, 1)} min` : "some never get made",
      },
      {
        id: "busy",
        label: `API servers stay under ${BUSY_LIMIT * 100}% busy`,
        pass: maxBusy < BUSY_LIMIT,
        detail: `peak ${round(maxBusy * 100)}%`,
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
      "Slow even before 9:10, when the servers are idle? Something heavy happens inside the request. Slow only at the peak? The servers are too busy.",
    dropped: "At the peak the API servers are full and turn uploads away. Add capacity, or make each upload cheaper to handle.",
    delay:
      "The queue fills faster than the workers drain it. You don't have to keep up with the peak, only clear the pile within 5 minutes.",
    busy: "At the peak the API servers go over the line. They need more headroom.",
    budget: "Something is oversized. Look for the cheapest setup that still passes every other check.",
  },
  spec: {
    know: [
      `Uploads run at ${BASE_RPS} a second. From 9:10 they climb over 5 minutes to ${PEAK_RPS} a second, hold there for 15 minutes, then ease back over 10.`,
      `An API server that only stores the original handles ${API_ASYNC_RPS} uploads a second and answers in ${API_ASYNC_MS} ms when idle. Making the three thumbnails inline adds 400 ms of CPU, so it handles only ${API_SYNC_RPS} a second and answers in ${API_SYNC_MS} ms when idle. Either way it costs ${money(API_COST)} a month.`,
      "Response time stays close to the idle time until a pool is about 70% busy, then climbs steeply: 3× at 80%, about 8× at 90%. Past full, extra uploads are turned away.",
      "Here the API receives every photo. In practice the browser often uploads the original straight to object storage with a presigned URL, and the API only records the metadata and queues the job; that takes the 2.5 MB bodies off the API servers entirely.",
      `A worker makes thumbnails for ${WORKER_RPS} images a second for ${money(WORKER_COST)} a month. The queue costs ${money(QUEUE_COST)} a month and keeps every job until a worker takes it.`,
      "A thumbnail's delay is how long its job waits in the queue.",
    ],
    pass: [
      `Uploads answer within ${LATENCY_LIMIT_MS} ms`,
      "No upload is turned away",
      `Every thumbnail is ready within ${DELAY_LIMIT_MIN} minutes`,
      `API servers stay under ${BUSY_LIMIT * 100}% busy`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Queue-based load leveling",
        url: "https://learn.microsoft.com/en-us/azure/architecture/patterns/queue-based-load-leveling",
        note: "Why a queue lets you size workers for the average, not the peak.",
      },
    ],
  },
};
