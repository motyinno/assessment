import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const MINUTES = 60;

/** People logging in from home: one address each. */
const HOME_RPS = 60;
/** One in ten home logins is someone who mistyped and tries again, up to this many times a minute. */
const RETRY_SHARE = 0.1;
const RETRY_PER_MIN = 3;

/** The office: 300 staff behind one address, all logging in around 9:00. */
const OFFICE_STAFF = 300;
const OFFICE_PEAK_PER_MIN = 120;
const OFFICE = { start: 0, rise: 5, hold: 10, fall: 10 };
/** The office address on the allowlist gets its own, bigger limit. */
const OFFICE_ALLOW_PER_MIN = 200;

const BOT_IPS = 600;
const BOT_PER_MIN = 300;
const ATTACK = { start: 10, rise: 2, hold: 48, fall: 0 };

const HUMAN_SOLVE = 0.98;
/** CAPTCHAs filter out cheap bots. Some pay a solving farm; price and the farm's capacity cap how many solves each buys. */
const BOT_PAYING_SHARE = 0.2;
const BOT_SOLVES_PER_MIN = 3;
const FARM_PRICE_PER_1000 = 2;

const SERVER_COST = 90;
const SERVER_CHECKS = 40;
const SERVER_MS = 100;
const STORE_COST = 25;

const GUESS_LIMIT = 45;
const BLOCKED_LIMIT = 0.01;
const CAPTCHA_LIMIT = 0.02;
const OFFICE_LIMIT = 0.1;
const BUSY_LIMIT = 0.75;
const BUDGET = 400;

type Key = "ip" | "account" | "allow";

function read(c: BuildChoices) {
  const action = c.action === "captcha" ? "captcha" : "block";
  const store = c.store === "shared" ? "shared" : "local";
  const key: Key = c.key === "account" || c.key === "allow" ? c.key : "ip";
  const limit = Math.max(1, Math.round(Number(c.limit) || 1));
  const servers = Math.max(1, Math.round(Number(c.servers) || 1));
  return { action, store, key, limit, servers } as const;
}

function monthlyCost(c: BuildChoices): number {
  const r = read(c);
  return r.servers * SERVER_COST + (r.store === "shared" ? STORE_COST : 0);
}

/**
 * Attempts over the limit, per minute, for one counter key that sends `perMin`
 * attempts. A shared store sees them all. Local counters each see the share
 * the load balancer sends them: round robin per request. Heavy senders spread
 * evenly (the limit becomes `limit × servers`); a person's 3 retries, mixed in
 * with everyone else's traffic, land on whichever server is next, so two can
 * hit the same one and trip its counter early (averaged over every placement).
 */
function overLimit(perMin: number, limit: number, store: "local" | "shared", servers: number): number {
  if (store === "shared" || servers === 1) return Math.max(0, perMin - limit);
  if (perMin > 10) return Math.max(0, perMin - limit * servers);
  // Few attempts: average over every way they can land on the servers.
  const n = Math.round(perMin);
  let total = 0;
  let ways = 0;
  const counts = new Array<number>(servers).fill(0);
  const walk = (i: number) => {
    if (i === n) {
      ways++;
      total += counts.reduce((s, x) => s + Math.max(0, x - limit), 0);
      return;
    }
    for (let s = 0; s < servers; s++) {
      counts[s]++;
      walk(i + 1);
      counts[s]--;
    }
  };
  walk(0);
  return total / ways;
}

export const day03Build: BuildDef = {
  title: "Hold off the bots",
  story:
    "At 9:10 bots on 600 addresses start trying stolen passwords against accounts with gift-card balances. Meanwhile a whole office of Sleighbell fans logs in from one address. Slow the bots to a trickle without locking out the office, and keep the auth servers standing.",
  startClock: "9:00",
  event: { t: ATTACK.start, label: "Attack starts" },
  budget: BUDGET,
  knobs: [
    {
      id: "key",
      kind: "choice",
      label: "Count login attempts per",
      default: "ip",
      options: [
        { id: "ip", label: "Address", detail: "one counter per IP" },
        { id: "account", label: "Address and account", detail: "one counter per IP + email pair" },
        { id: "allow", label: "Address, office allowlisted", detail: `the known office IP gets its own limit of ${OFFICE_ALLOW_PER_MIN}/min` },
      ],
    },
    {
      id: "limit",
      kind: "count",
      label: "Attempts allowed per counter, per minute",
      detail: "over it, the action below applies",
      min: 1,
      max: 120,
      default: 120,
    },
    {
      id: "action",
      kind: "choice",
      label: "Over the limit",
      default: "block",
      options: [
        { id: "block", label: "Reject with 429", detail: "try again in a minute" },
        { id: "captcha", label: "Ask for a CAPTCHA", detail: "solve it and the attempt goes through" },
      ],
    },
    {
      id: "store",
      kind: "choice",
      label: "Counters live",
      default: "local",
      options: [
        { id: "local", label: "In each auth server", detail: "free, each server counts on its own" },
        { id: "shared", label: "In a shared store", detail: `one count for all servers · ${money(STORE_COST)}/mo` },
      ],
    },
    {
      id: "servers",
      kind: "count",
      label: "Auth servers",
      detail: `${SERVER_CHECKS} password checks/s each · ${money(SERVER_COST)}/mo`,
      min: 1,
      max: 20,
      default: 3,
    },
  ],
  series: [
    { id: "guesses", label: "Bot password guesses", unit: "/s", threshold: GUESS_LIMIT, max: 400 },
    { id: "busy", label: "Auth servers busy", unit: "%", threshold: BUSY_LIMIT * 100, max: 100 },
    { id: "office", label: "Office logins stopped", unit: "%", threshold: OFFICE_LIMIT * 100, max: 100 },
  ],
  diagram(c) {
    const r = read(c);
    const per = r.key === "account" ? "IP + account" : r.key === "allow" ? "IP, office allowlisted" : "IP";
    const nodes = [
      { title: "People and bots", subtitle: "POST /login", shape: "pill" as const, edge: "round robin" },
      { title: "Load balancer", subtitle: `${r.servers} auth server${r.servers === 1 ? "" : "s"}`, edge: "count" },
      { title: "Rate limiter", subtitle: `${r.limit}/min per ${per} → ${r.action === "captcha" ? "CAPTCHA" : "429"}`, edge: r.store === "shared" ? "INCR" : "allowed" },
    ];
    if (r.store === "shared") nodes.push({ title: "Counter store", subtitle: "one count per key", edge: "allowed" });
    return [...nodes, { title: "Password check", subtitle: `${SERVER_MS} ms of CPU each`, edge: "read" }, { title: "Accounts", subtitle: "hashed passwords", shape: "db" as const }];
  },
  monthlyCost,
  simulate(c) {
    const r = read(c);
    const captcha = r.action === "captcha";
    const points: SimPoint[] = [];
    let maxGuesses = 0;
    let maxBusy = 0;
    let maxBlocked = 0;
    let maxCaptcha = 0;
    let maxOffice = 0;

    // Per-minute attempts each counter key sees, and how many go over.
    const retryOver = overLimit(RETRY_PER_MIN, r.limit, r.store, r.servers);
    // Credential stuffing tries each account about once: an IP + account counter never fills up.
    const botOver = r.key === "account" ? 0 : overLimit(BOT_PER_MIN, r.limit, r.store, r.servers);
    const botSolved = captcha ? Math.min(botOver, BOT_PAYING_SHARE * BOT_SOLVES_PER_MIN) : 0;
    const botThrough = BOT_PER_MIN - botOver + botSolved;

    for (const t of timeline(MINUTES)) {
      const retryKeys = ((HOME_RPS * RETRY_SHARE) / RETRY_PER_MIN) * 60;
      const officePerMin = OFFICE_PEAK_PER_MIN * pulse(t, OFFICE.start, OFFICE.rise, OFFICE.hold, OFFICE.fall);
      // The office: one key for the whole address, unless the counter includes the account or the address is allowlisted.
      const officeOver =
        r.key === "account"
          ? 0
          : r.key === "allow"
            ? overLimit(officePerMin, OFFICE_ALLOW_PER_MIN, r.store, r.servers)
            : overLimit(officePerMin, r.limit, r.store, r.servers);

      const people = HOME_RPS + officePerMin / 60;
      const peopleOver = (retryKeys * retryOver) / 60 + officeOver / 60;
      const peopleThrough = people - peopleOver + (captcha ? peopleOver * HUMAN_SOLVE : 0);
      const blocked = people - peopleThrough;

      const bots = BOT_IPS * pulse(t, ATTACK.start, ATTACK.rise, ATTACK.hold, ATTACK.fall);
      const guesses = (bots * botThrough) / 60;

      const p = pool(peopleThrough + guesses, SERVER_CHECKS, r.servers, SERVER_MS);
      const officeShare = officePerMin > 1 ? officeOver / officePerMin : 0;
      maxGuesses = Math.max(maxGuesses, guesses);
      maxBusy = Math.max(maxBusy, p.busy);
      maxBlocked = Math.max(maxBlocked, people ? blocked / people : 0);
      maxCaptcha = Math.max(maxCaptcha, captcha && people ? peopleOver / people : 0);
      maxOffice = Math.max(maxOffice, officeShare);
      points.push({
        t,
        values: { guesses: round(guesses, 1), busy: round(p.busy * 100, 1), office: round(officeShare * 100, 1) },
      });
    }

    const cost = monthlyCost(c);
    const checks = [
      {
        id: "guesses",
        label: `Bots get at most ${GUESS_LIMIT} password guesses a second`,
        pass: maxGuesses <= GUESS_LIMIT,
        detail: `peak ${round(maxGuesses)}/s`,
      },
      {
        id: "office",
        label: `The office isn't treated like a bot: under ${OFFICE_LIMIT * 100}% of its logins stopped`,
        pass: maxOffice < OFFICE_LIMIT,
        detail: `worst minute ${round(maxOffice * 100)}% ${captcha ? "got a CAPTCHA" : "turned away"}`,
      },
      {
        id: "blocked",
        label: `Under ${BLOCKED_LIMIT * 100}% of people's attempts are turned away`,
        pass: maxBlocked < BLOCKED_LIMIT,
        detail: `worst minute ${round(maxBlocked * 100, 1)}%`,
      },
      {
        id: "captcha",
        label: `Under ${CAPTCHA_LIMIT * 100}% of people's attempts get a CAPTCHA`,
        pass: maxCaptcha < CAPTCHA_LIMIT,
        detail: captcha ? `worst minute ${round(maxCaptcha * 100, 1)}%` : "no CAPTCHA in use",
      },
      {
        id: "busy",
        label: `Auth servers stay under ${BUSY_LIMIT * 100}% busy`,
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
    guesses:
      "Count what each bot address gets: addresses × allowed per minute ÷ 60. Counters in each server multiply the limit by the number of servers. And a bot tries each account only once, so a counter that includes the account never fills up.",
    office:
      "300 people share the office's address, so any per-address limit tight enough for bots stops most of them every morning. A CAPTCHA is still a wall for them. You know this address: treat it differently.",
    blocked: "Someone who mistypes tries up to 3 times a minute. Leave room for that, and remember that local counters may see two of those tries on the same server.",
    captcha: "Too tight a limit catches people who simply mistyped their password. Leave room for a few retries a minute.",
    busy: "Every attempt that gets through costs a 100 ms password check. Let fewer bot guesses through, or add servers.",
    budget: "Servers cost the most. Turning bots away before the password check is far cheaper than paying to check their guesses.",
  },
  spec: {
    know: [
      `People at home log in ${HOME_RPS} times a second, one address each. ${RETRY_SHARE * 100}% of those are someone who mistyped and tries up to ${RETRY_PER_MIN} times in a minute, on the same account.`,
      `An office of ${OFFICE_STAFF} staff shares one known address. From 9:00 their logins climb over ${OFFICE.rise} minutes to ${OFFICE_PEAK_PER_MIN} a minute, hold for ${OFFICE.hold} minutes and ease off over ${OFFICE.fall}. Each person logs in to their own account.`,
      `From 9:10 bots on ${BOT_IPS} addresses try ${BOT_PER_MIN} leaked email and password pairs a minute each, ramping up over ${ATTACK.rise} minutes, until the end of the hour. Each pair names a different account.`,
      `Over the limit, a 429 turns the attempt away. A CAPTCHA lets it through if solved: people solve ${HUMAN_SOLVE * 100}%. A CAPTCHA mainly filters out cheap bots: solving farms beat most CAPTCHAs, but at about ${money(FARM_PRICE_PER_1000)} per 1,000 and with limited capacity. ${BOT_PAYING_SHARE * 100}% of bot addresses pay, and each buys about ${BOT_SOLVES_PER_MIN} solves a minute, so ${BOT_SOLVES_PER_MIN} extra attempts. The rest give up.`,
      `The allowlist gives the office's address its own limit of ${OFFICE_ALLOW_PER_MIN} a minute; everyone else gets the limit you set.`,
      `The load balancer sends each request to the next server in turn (round robin per request). Counters in each auth server only see what lands there: an address sending many attempts gets about servers × the limit, while a person's few retries, mixed in with everyone else's traffic, can land two on the same server.`,
      `A shared store keeps one count per key for all servers and costs ${money(STORE_COST)} a month. An auth server checks ${SERVER_CHECKS} passwords a second (${SERVER_MS} ms of CPU each) and costs ${money(SERVER_COST)} a month. Rejected attempts and CAPTCHAs cost it nothing.`,
      "Even 45 guesses a second is about 160,000 an hour; at the 0.1–2% that work, that's roughly 160–3,200 accounts an hour. Rate limiting protects capacity; breach-list checks and step-up MFA are what protect the accounts.",
      "A per-address limit would also hurt phones behind a carrier's shared address. Real limiters count only failed logins and key them on the address plus a device cookie or the account; the office allowlist stands in for that here.",
      "The checks look at the worst minute of the hour.",
    ],
    pass: [
      `Bots get at most ${GUESS_LIMIT} password guesses a second`,
      `The office isn't treated like a bot: under ${OFFICE_LIMIT * 100}% of its logins stopped`,
      `Under ${BLOCKED_LIMIT * 100}% of people's attempts are turned away`,
      `Under ${CAPTCHA_LIMIT * 100}% of people's attempts get a CAPTCHA`,
      `Auth servers stay under ${BUSY_LIMIT * 100}% busy`,
      `Stays within ${money(BUDGET)} a month`,
    ],
    links: [
      {
        title: "Rate limiting strategies and techniques",
        url: "https://cloud.google.com/architecture/rate-limiting-strategies-techniques",
        note: "Token buckets, where to keep counters, and what to do with requests over the limit.",
      },
      {
        title: "OWASP: Credential stuffing prevention",
        url: "https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html",
        note: "Why per-IP limits alone aren't enough, and what CAPTCHAs, breached-credential checks and MFA add.",
      },
    ],
  },
};
