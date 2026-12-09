import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day01Quiz: Question[] = [
  {
    id: "storage",
    kind: "estimate",
    prompt: "You get 3,500,000 uploads a day and keep everything for a year: the 2.5 MB original plus three 30 KB thumbnails. How many terabytes is that?",
    unit: "TB",
    answer: (3_500_000 * 365 * (2.5e6 + 3 * 30e3)) / 1e12,
    tolerance: 0.15,
    placeholder: "e.g. 50",
    helpers: [
      { label: "years → days", op: "×", value: 365 },
      { label: "MB → bytes", op: "×", value: 1e6, display: "10⁶" },
      { label: "bytes → TB", op: "÷", value: 1e12, display: "10¹²" },
    ],
    explanation:
      "3.5M × 365 ≈ 1.28 billion photos a year, each about 2.59 MB, so roughly 3,300 TB. Notice the originals are 96% of it: thumbnails are cheap, the photos are what you pay to keep.",
  },
  {
    id: "where-resize",
    kind: "choice",
    prompt: "Where should the three thumbnails be made?",
    options: [
      {
        id: "a",
        text: "Inside the upload request, before it returns",
        why: "The user waits ~400 ms longer for every photo, and each API server handles ten times fewer uploads, so a spike needs ten times the servers.",
      },
      {
        id: "b",
        text: "In the browser, before uploading",
        why: "It saves server CPU, but you now trust whatever the client sends, slow phones suffer, and changing a size means shipping a new app.",
      },
      {
        id: "c",
        text: "By background workers, from a queue",
        why: "The upload returns as soon as the original is stored. Workers make the thumbnails at their own pace, and you can scale them apart from the API.",
      },
      {
        id: "d",
        text: "On first view, resized on the fly by the CDN",
        why: "A real production pattern (imgix, Cloudflare Images, Thumbor), with an origin shield to collapse repeat requests. The cost is one more service to run and a slow first view of every image, which this feed wants to avoid.",
      },
    ],
    correct: "c",
    explanation:
      "Moving slow work off the request path is the classic fix: the API stays fast and cheap, and the queue absorbs bursts the workers can't keep up with right now.",
  },
  {
    id: "backlog",
    kind: "estimate",
    prompt: "Uploads hold at 400 a second for 15 minutes. Your workers make thumbnails for 340 images a second. How many jobs pile up in the queue by the end?",
    unit: "jobs",
    answer: (400 - 340) * 15 * 60,
    tolerance: 0.15,
    placeholder: "e.g. 10000",
    helpers: [{ label: "minutes → seconds", op: "×", value: 60 }],
    explanation:
      "The queue grows by 400 − 340 = 60 jobs a second, for 900 seconds: 54,000 jobs. Once the spike passes, uploads keep coming at about 40 a second, so the pile shrinks by roughly 300 a second and is gone in about 3 minutes. You don't need workers for the full peak.",
  },
  {
    id: "crash",
    kind: "choice",
    prompt: "A worker crashes halfway through a job. What makes sure that photo still gets its thumbnails?",
    options: [
      {
        id: "a",
        text: "The worker deletes the job from the queue as soon as it takes it",
        why: "That is the opposite: once the job is gone, a crash loses it for good.",
      },
      {
        id: "b",
        text: "The worker acknowledges the job only after the thumbnails are saved",
        why: "An unacknowledged job becomes visible again after a timeout, and another worker picks it up. Make the work idempotent, since it can run twice.",
      },
      {
        id: "c",
        text: "The API retries the upload until the thumbnails exist",
        why: "The API has already answered the user. Holding the request open would bring back the problem the queue solved.",
      },
      {
        id: "d",
        text: "A nightly job finds photos without thumbnails",
        why: "A useful safety net, but the user waits until tomorrow. It shouldn't be the main way.",
      },
    ],
    correct: "b",
    explanation:
      "Ack after the work is done gives at-least-once delivery: jobs survive crashes, and some may run twice. Writing thumbnails to a fixed key such as photo-id/size makes a second run harmless.",
  },
  {
    id: "parts",
    kind: "matching",
    prompt: "Match each part to its job.",
    left: [
      { id: "queue", text: "Queue" },
      { id: "worker", text: "Worker" },
      { id: "storage", text: "Object storage" },
      { id: "cdn", text: "CDN" },
    ],
    right: [
      { id: "serve", text: "Serves thumbnails close to the viewer" },
      { id: "hold", text: "Holds resize jobs until someone takes them" },
      { id: "keep", text: "Durable home of every original and thumbnail" },
      { id: "resize", text: "Turns one original into three sizes" },
    ],
    pairs: { queue: "hold", worker: "resize", storage: "keep", cdn: "serve" },
    explanation:
      "The queue decouples the upload from the work, workers do the CPU-heavy part, object storage keeps the bytes, and the CDN keeps viewers from hitting storage for every scroll.",
  },
  {
    id: "notify",
    kind: "choice",
    prompt: "The feed shows a placeholder until the thumbnail is ready. How should the app find out it's ready?",
    options: [
      {
        id: "a",
        text: "Keep the upload request open until the workers finish",
        why: "That puts the user back in the waiting room, which the queue was meant to avoid.",
      },
      {
        id: "b",
        text: "Poll a status endpoint every few seconds, or get a push over a WebSocket",
        why: "Both keep the upload fast. Polling is simplest to start with; a push is nicer once you already have a realtime channel.",
      },
      {
        id: "c",
        text: "Guess: wait 10 seconds, then show the thumbnail URL",
        why: "In a spike the delay is minutes, so users see broken images.",
      },
      {
        id: "d",
        text: "Make the worker email the user",
        why: "An email per photo is a fine way to lose users.",
      },
    ],
    correct: "b",
    explanation:
      "Async work needs a way back to the user. Store a status per photo (pending → ready), and let the client poll it or receive an event when it flips.",
  },
];
