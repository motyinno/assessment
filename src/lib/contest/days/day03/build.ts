import type { BuildChoices, BuildDef, SimPoint } from "../../types";
import { money, pool, pulse, round, timeline } from "../../sim";

// Every number here is restated in `spec.know` — keep them in sync.
const MINUTES = 60;

/** People logging in from home: one IP each. */
const HOME_RPS = 60;
/** One in ten home logins is someone who mistyped and tries again, up to this many times a minute. */
const RETRY_SHARE = 0.1;
const RETRY_PER_MIN = 3;

/** The office: 300 staff behind one IP, all logging in around 9:00. */
const OFFICE_PEAK_PER_MIN = 120;
const OFFICE = { start: 0, rise: 5, hold: 10, fall: 10 };

const BOT_IPS = 600;
const BOT_PER_MIN = 300;
const ATTACK = { start: 10, rise: 2, hold: 48, fall: 0 };

const HUMAN_SOLVE = 0.98;
const BOT_SOLVE = 0.003;

const SERVER_COST = 90;
const SERVER_CHECKS = 40;
const SERVER_MS = 100;
const STORE_COST = 25;

const GUESS_LIMIT = 50;
const BLOCKED_LIMIT = 0.01;
const CAPTCHA_LIMIT = 0.05;
const BUSY_LIMIT = 0.8;
const BUDGET = 400;

function read(c: BuildChoices) {
  const action = c.action === "captcha" ? "captcha" : "block";
  const store = c.store === "shared" ? "shared" : "local";
  const limit = Math.max(1, Math.round(Number(c.limit) || 1));
  const servers = Math.max(1, Math.round(Number(c.servers) || 1));
  return { action, store, limit, servers } as const;
}

/**
 * What an address that spreads over many connections (bots, a whole office) really gets per minute:
 * local counters only see the share the load balancer sends each server.
 */
const effectiveLimit = (r: ReturnType<typeof read>) => (r.store === "shared" ? r.limit : r.limit * r.servers);

function monthlyCost(c: BuildChoices): number {
  const r = read(c);
  return r.servers * SERVER_COST + (r.store === "shared" ? STORE_COST : 0);
}

/** Split one IP's attempts per minute into let through and over the limit. */
const split = (perMin: number, limit: number) => ({ under: Math.min(perMin, limit), over: Math.max(0, perMin - limit) });

export const day03Build: BuildDef = {
  title: "Hold off the bots",
  story:
    "At 9:10 bots on 600 addresses start trying stolen passwords against accounts with gift-card balances. Meanwhile a whole office of Sleighbell fans logs in from one address. Slow the bots to a trickle without locking out the office, and keep the auth servers standing.",
  startClock: "9:00",
  event: { t: ATTACK.start, label: "Attack starts" },
  budget: BUDGET,
  knobs: [
    {
      id: "limit",
      kind: "count",
      label: "Login attempts allowed per IP, per minute",
      detail: "counted per address",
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
      label: "Attempt counters live",
      default: "local",
      options: [
        { id: "local", label: "In each auth server", detail: "free, each server counts on its own" },
        { id: "shared", label: "In a shared store", detail: `one counter per IP for all servers · ${money(STORE_COST)}/mo` },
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
    { id: "captcha", label: "People asked for a CAPTCHA", unit: "%", threshold: CAPTCHA_LIMIT * 100, max: 20 },
  ],
  diagram(c) {
    const r = read(c);
    const limiter = r.limit >= OFFICE_PEAK_PER_MIN ? "barely limits anyone" : `${r.limit}/min per IP → ${r.action === "captcha" ? "CAPTCHA" : "429"}`;
    const nodes = [
      { title: "People and bots", subtitle: "POST /login", shape: "pill" as const, edge: "spread" },
      { title: "Load balancer", subtitle: `${r.servers} auth server${r.servers === 1 ? "" : "s"}`, edge: "count" },
      { title: "Rate limiter", subtitle: limiter, edge: r.store === "shared" ? "INCR" : "allowed" },
    ];
    if (r.store === "shared") nodes.push({ title: "Counter store", subtitle: "one count per IP", edge: "allowed" });
    return [...nodes, { title: "Password check", subtitle: `${SERVER_MS} ms of CPU each`, edge: "read" }, { title: "Accounts", subtitle: "hashed passwords", shape: "db" as const }];
  },
  monthlyCost,
  simulate(c) {
    const r = read(c);
    const L = effectiveLimit(r);
    const points: SimPoint[] = [];
    let maxGuesses = 0;
    let maxBusy = 0;
    let maxBlocked = 0;
    let maxCaptcha = 0;

    for (const t of timeline(MINUTES)) {
      // People, in attempts per second.
      const retryIps = (HOME_RPS * RETRY_SHARE) / RETRY_PER_MIN * 60;
      // One person's retries reuse one connection, so they land on one server and meet the plain limit.
      const retry = split(RETRY_PER_MIN, r.limit);
      const officePerMin = OFFICE_PEAK_PER_MIN * pulse(t, OFFICE.start, OFFICE.rise, OFFICE.hold, OFFICE.fall);
      const office = split(officePerMin, L);
      const people = HOME_RPS + officePerMin / 60;
      const peopleOver = (retryIps * retry.over) / 60 + office.over / 60;

      const bots = BOT_IPS * pulse(t, ATTACK.start, ATTACK.rise, ATTACK.hold, ATTACK.fall);
      const bot = split(BOT_PER_MIN, L);

      const captcha = r.action === "captcha";
      const peopleThrough = people - peopleOver + (captcha ? peopleOver * HUMAN_SOLVE : 0);
      const blocked = people - peopleThrough;
      const guesses = (bots * (bot.under + (captcha ? bot.over * BOT_SOLVE : 0))) / 60;

      const p = pool(peopleThrough + guesses, SERVER_CHECKS, r.servers, SERVER_MS);
      const blockedShare = people ? blocked / people : 0;
      const captchaShare = captcha && people ? peopleOver / people : 0;
      maxGuesses = Math.max(maxGuesses, guesses);
      maxBusy = Math.max(maxBusy, p.busy);
      maxBlocked = Math.max(maxBlocked, blockedShare);
      maxCaptcha = Math.max(maxCaptcha, captchaShare);
      points.push({
        t,
        values: { guesses: round(guesses, 1), busy: round(p.busy * 100, 1), captcha: round(captchaShare * 100, 1) },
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
        id: "blocked",
        label: `Under ${BLOCKED_LIMIT * 100}% of people's attempts are turned away`,
        pass: maxBlocked < BLOCKED_LIMIT,
        detail: `worst minute ${round(maxBlocked * 100, 1)}%`,
      },
      {
        id: "captcha",
        label: `Under ${CAPTCHA_LIMIT * 100}% of people's attempts get a CAPTCHA`,
        pass: maxCaptcha < CAPTCHA_LIMIT,
        detail: r.action === "captcha" ? `worst minute ${round(maxCaptcha * 100, 1)}%` : "no CAPTCHA in use",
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
      "Each bot address gets every attempt up to the limit. Count it: addresses × allowed per minute ÷ 60. If counters live in each server, an address really gets the limit times the number of servers.",
    blocked:
      "The office shares one address, so a tight limit hits 300 people at once. Rejecting them outright locks them out; there are gentler ways to handle someone over the limit.",
    captcha: "Too tight a limit catches people who simply mistyped their password. Leave room for a few retries a minute.",
    busy: "Every attempt that gets through costs a 100 ms password check. Let fewer bot guesses through, or add servers.",
    budget: "Servers cost the most. Turning bots away before the password check is far cheaper than paying to check their guesses.",
  },
  spec: {
    know: [
      `People at home log in ${HOME_RPS} times a second, one address each. ${RETRY_SHARE * 100}% of those are someone who mistyped and tries up to ${RETRY_PER_MIN} times in a minute.`,
      `An office of 300 staff shares one address. From 9:00 their logins climb over ${OFFICE.rise} minutes to ${OFFICE_PEAK_PER_MIN} a minute, hold for ${OFFICE.hold} minutes and ease off over ${OFFICE.fall}.`,
      `From 9:10 bots on ${BOT_IPS} addresses try ${BOT_PER_MIN} passwords a minute each, ramping up over ${ATTACK.rise} minutes, until the end of the hour.`,
      `Over the limit, a 429 turns the attempt away. A CAPTCHA lets it through if solved: people solve ${HUMAN_SOLVE * 100}%, bots ${BOT_SOLVE * 100}% (through paid solving farms).`,
      `Counters in each auth server only see the attempts the load balancer sends there, so an address that opens many connections (bots, a whole office) really gets N times the limit with N servers. One person's retries reuse one connection and land on one server. A shared store keeps one count per address and costs ${money(STORE_COST)} a month.`,
      `An auth server checks ${SERVER_CHECKS} passwords a second (${SERVER_MS} ms of CPU each) and costs ${money(SERVER_COST)} a month. Rejected attempts and CAPTCHAs cost it nothing.`,
      "The checks look at the worst minute of the hour.",
    ],
    pass: [
      `Bots get at most ${GUESS_LIMIT} password guesses a second`,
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
        note: "Why per-IP limits alone aren't enough, and what CAPTCHAs and MFA add.",
      },
    ],
  },
};
