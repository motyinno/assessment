import type { DayMeta } from "../../types";

export const day03Meta: DayMeta = {
  day: 3,
  title: "Login under attack",
  story: {
    from: "gus",
    message:
      "Those short links worked a little too well. Overnight a few of them turned up on a carding forum, right next to lists of leaked passwords, and since then we see waves of login attempts against accounts with gift-card balances — thousands a second from a few hundred addresses. Auth CPU pins every time, and the next wave is due this morning. Careful with the corporate office that buys gifts for 300 staff: they all log in from one address.",
  },
  brief:
    "Bots are trying leaked email and password pairs against Sleighbell accounts, hoping to find gift-card balances to drain. Every attempt costs a slow password check. Decide how to count login attempts and what to do when someone goes over the limit, without locking out real people.",
  doc: {
    intro:
      "Bots are trying leaked email and password pairs against Sleighbell accounts, hoping to find gift-card balances to drain. Every attempt costs a slow password check. Decide how to count login attempts and what to do when someone goes over the limit, without locking out real people.",
    diagram: [
      { title: "People and bots", subtitle: "POST /login", shape: "pill", edge: "spread" },
      { title: "Load balancer", subtitle: "round robin", edge: "forward" },
      { title: "Auth servers", subtitle: "check the password", edge: "read" },
      { title: "Accounts", subtitle: "hashed passwords", shape: "db" },
    ],
    bullets: [
      "Passwords are hashed with a deliberately slow function, so every check costs about 100 ms of CPU.",
      "Credential stuffing uses real leaked pairs: roughly 0.1–2% of them work, so at thousands of guesses a second the volume is what hurts.",
      "Some real customers share one address: offices, schools, mobile carriers behind NAT.",
    ],
    facts: [
      { label: "Normal logins", value: "~60 / s" },
      { label: "Attack", value: "600 IPs × 300 / min" },
      { label: "Password check", value: "~100 ms CPU" },
      { label: "Office behind one IP", value: "300 people" },
    ],
  },
};
