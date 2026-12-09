/**
 * Small building blocks for build simulations. Each day composes them into its
 * own model; they are deliberately rough — enough to make a trade-off visible,
 * and spelled out in the day's spec so nothing is hidden. Pure and
 * deterministic: the server re-runs the same code to award a pass.
 */

/** One step per minute over `minutes` minutes, inclusive of both ends. */
export function timeline(minutes: number): number[] {
  return Array.from({ length: minutes + 1 }, (_, t) => t);
}

/** Smooth 0→1 between t0 and t1 (eased), 1 afterwards. */
export function ramp(t: number, t0: number, t1: number): number {
  if (t <= t0) return 0;
  if (t >= t1) return 1;
  const x = (t - t0) / (t1 - t0);
  return x * x * (3 - 2 * x);
}

/** 0 before `start`, ramps up over `rise`, holds for `hold`, decays over `fall`. */
export function pulse(t: number, start: number, rise: number, hold: number, fall: number): number {
  const up = ramp(t, start, start + rise);
  const down = 1 - ramp(t, start + rise + hold, start + rise + hold + fall);
  return Math.min(up, down);
}

export interface PoolLoad {
  /** Share of capacity in use, 0–1 (capped at 1). */
  busy: number;
  /** Requests per second actually served. */
  served: number;
  /** Requests per second turned away. */
  dropped: number;
  /** Response time in ms for served requests. */
  latencyMs: number;
}

/**
 * A pool of identical multi-core servers behind a load balancer. Response
 * time stays close to `serviceMs` until the pool is about 70% busy, then
 * climbs steeply: 3× at 80%, ~8× at 90%. Past capacity the excess is dropped.
 */
export function pool(load: number, perServer: number, count: number, serviceMs: number): PoolLoad {
  const capacity = Math.max(0, perServer * count);
  if (capacity === 0) return { busy: 1, served: 0, dropped: load, latencyMs: Infinity };
  const served = Math.min(load, capacity);
  const busy = served / capacity;
  const b = Math.min(busy, 0.95);
  const latencyMs = serviceMs * (1 + b ** 4 / (1 - b));
  return { busy, served, dropped: load - served, latencyMs };
}

export const round = (n: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

export const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
