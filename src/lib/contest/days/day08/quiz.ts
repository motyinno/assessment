import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day08Quiz: Question[] = [
  {
    id: "littles-law",
    kind: "estimate",
    prompt:
      "Product pages arrive at 1,500 a second. Recommendations hang and never answer, so every page holds its thread until the server's own 30-second request timeout kills it. How many threads are busy at once?",
    unit: "threads",
    answer: 1500 * 30,
    tolerance: 0.15,
    placeholder: "e.g. 5000",
    helpers: [{ label: "ms → seconds", op: "÷", value: 1000 }],
    explanation:
      "Little's law: items in the system = arrival rate × time each one stays. 1,500 × 30 = 45,000 threads — about 225 servers of 200 threads. No budget scales its way out of a hang.",
  },
  {
    id: "with-timeout",
    kind: "estimate",
    prompt:
      "Same 1,500 pages a second, but now the call gives up after 300 ms. With 80 ms of the page's own work, how many threads are busy at once while recommendations are down?",
    unit: "threads",
    answer: 1500 * 0.38,
    tolerance: 0.15,
    placeholder: "e.g. 1000",
    helpers: [{ label: "ms → seconds", op: "÷", value: 1000 }],
    explanation:
      "Each page now holds a thread for 0.08 + 0.3 = 0.38 s, so 1,500 × 0.38 = 570 threads. A timeout turns an unbounded pile-up into a fixed cost — but 570 is still more than two servers' 400 threads, which is why you also stop calling a service you know is down.",
  },
  {
    id: "breaker-states",
    kind: "choice",
    prompt: "A circuit breaker is open. What happens to the next call to recommendations?",
    options: [
      {
        id: "a",
        text: "It waits in a queue until the service recovers",
        why: "Waiting is exactly what holds threads. An open breaker answers immediately instead.",
      },
      {
        id: "b",
        text: "It fails at once without touching the network, so the caller can use its fallback",
        why: "Right. After a cool-down the breaker goes half-open and lets a trial call through; if that succeeds it closes again.",
      },
      {
        id: "c",
        text: "It is retried three times with backoff",
        why: "Retrying a service that is already drowning adds load. A breaker exists to stop calling, not to call more.",
      },
      {
        id: "d",
        text: "It goes to a different recommendations server picked at random",
        why: "That's load balancing. When the whole service hangs, every server behind it is just as stuck.",
      },
    ],
    correct: "b",
    explanation:
      "Closed → calls flow and failures are counted. Open → calls fail fast. Half-open → one trial call decides whether to close again or stay open for another cool-down.",
  },
  {
    id: "no-timeout-breaker",
    kind: "choice",
    prompt: "You turn on a circuit breaker but leave the call with no timeout. The server's own 30-second request timeout kills the page, but it doesn't cancel the outgoing call or report it as failed. Recommendations start hanging. What happens?",
    options: [
      {
        id: "a",
        text: "The breaker opens within a second and pages recover",
        why: "It opens on failures. A call with no timeout never fails — it just hangs — so the breaker never sees an error.",
      },
      {
        id: "b",
        text: "Threads pile up; the breaker never sees a failure",
        why: "Right. A hung call never returns an error, so a failure-counting breaker stays closed. The timeout is what turns a hang into a failure it can count.",
      },
      {
        id: "c",
        text: "The breaker opens after the first 30-second hang and pages recover",
        why: "Killing the page doesn't cancel the call or mark it failed, so the breaker counts nothing. (Where a request timeout does cancel the call as an error, a breaker could open after the first 30 s — by then 45,000 threads are already stuck.)",
      },
      {
        id: "d",
        text: "The load balancer marks the product pages unhealthy and restarts them",
        why: "Restarting healthy servers that are only waiting on a dependency makes it worse: you lose capacity and the hang is still there.",
      },
    ],
    correct: "b",
    explanation:
      "Timeouts come first: they bound how long anything waits and produce the failures that breakers, retries and fallbacks react to. Some breakers (Resilience4j, for one) can also trip on a share of slow calls — but calls already in flight still hold their threads until something times them out.",
  },
  {
    id: "readiness",
    kind: "choice",
    prompt: "Should a product page server report itself unhealthy to the load balancer while recommendations are down?",
    options: [
      {
        id: "a",
        text: "Yes — fail the health check whenever any dependency fails",
        why: "Then every server fails together and the load balancer has nowhere to send shoppers. A soft dependency should not take the page down.",
      },
      {
        id: "b",
        text: "No — keep it to what this server itself needs to serve a page",
        why: "Right. Pages can still render with cached bestsellers, so the server is ready. Health checks that follow dependencies turn one outage into a total one.",
      },
      {
        id: "c",
        text: "Yes, but only the liveness check, so the server restarts",
        why: "A restart doesn't fix a dependency. The server comes back to the same hanging service and you've lost warm caches.",
      },
      {
        id: "d",
        text: "It doesn't matter, the load balancer ignores health checks under load",
        why: "Load balancers rely on health checks most of all under load.",
      },
    ],
    correct: "b",
    explanation:
      "Liveness: is this process stuck? Readiness: can it serve traffic right now? Neither should depend on a soft dependency that has a fallback.",
  },
  {
    id: "patterns",
    kind: "matching",
    prompt: "Match each resilience pattern to what it does.",
    left: [
      { id: "timeout", text: "Timeout" },
      { id: "breaker", text: "Circuit breaker" },
      { id: "bulkhead", text: "Bulkhead" },
      { id: "fallback", text: "Fallback" },
    ],
    right: [
      { id: "skip", text: "Stops calling a dependency that keeps failing" },
      { id: "bound", text: "Caps how long one call can hold a thread" },
      { id: "degrade", text: "Serves something good enough when the call fails" },
      { id: "isolate", text: "Gives each dependency its own limited pool, so one can't starve the rest" },
    ],
    pairs: { timeout: "bound", breaker: "skip", bulkhead: "isolate", fallback: "degrade" },
    explanation:
      "Together they keep a failure local: the timeout bounds the wait, the bulkhead bounds how many threads a dependency can take, the breaker stops the calls, and the fallback keeps the page useful.",
  },
];
