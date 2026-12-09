import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day03Quiz: Question[] = [
  {
    id: "cores",
    kind: "estimate",
    prompt: "Bots send 2,000 login attempts a second, and each password check takes 100 ms of one CPU core. How many cores do you need just to check their guesses?",
    unit: "cores",
    answer: 2000 * 0.1,
    tolerance: 0.15,
    placeholder: "e.g. 50",
    helpers: [{ label: "ms → seconds", op: "÷", value: 1000 }],
    explanation:
      "2,000 × 0.1 s = 200 core-seconds every second, so about 200 cores. A slow hash is what makes stolen password databases hard to crack, and it's also why every guess you let through costs real money. Reject early, before the hash.",
  },
  {
    id: "bucket",
    kind: "estimate",
    prompt: "A token bucket holds up to 5 tokens and gains one token every 6 seconds, the first at 6 s. It starts full. What's the most login attempts one address can make in the first 60 seconds, counting the token that arrives at exactly 60 s?",
    unit: "attempts",
    answer: 5 + 10,
    tolerance: 0.15,
    placeholder: "e.g. 8",
    helpers: [],
    explanation:
      "The 5 saved tokens go at once, then tokens arrive at 6, 12, … 60 s: 10 more, so 15. After that it settles to 10 a minute. The bucket size is the burst you forgive; the refill rate is the long-run limit.",
  },
  {
    id: "counters",
    kind: "choice",
    prompt: "You have 6 auth servers behind a round-robin load balancer, and each keeps its own counter of attempts per address, limit 5 a minute. What does a bot actually get?",
    options: [
      {
        id: "a",
        text: "5 attempts a minute, as configured",
        why: "Only if every attempt lands on the same server. The load balancer spreads them, and each server counts only its share.",
      },
      {
        id: "b",
        text: "Up to 30 attempts a minute",
        why: "Each of the 6 servers lets through 5 before it notices, so the real limit grows every time you add a server.",
      },
      {
        id: "c",
        text: "Fewer than 5, because the servers share the work",
        why: "Spreading the load doesn't spread the counting: nothing adds the six counts together.",
      },
      {
        id: "d",
        text: "None, because a bot can't reach more than one server",
        why: "Round robin works per request, so a bot's attempts go to every server in turn whatever connections it uses.",
      },
    ],
    correct: "b",
    explanation:
      "Per-server counters make the limit depend on how many servers you run. Keep counters in a shared store such as Redis (INCR with an expiry, or a token bucket script), or route each address to the same server.",
  },
  {
    id: "codes",
    kind: "matching",
    prompt: "Match each response to when the login API sends it.",
    left: [
      { id: "429", text: "429 Too Many Requests" },
      { id: "retry", text: "Retry-After header" },
      { id: "401", text: "401 Unauthorized" },
      { id: "403", text: "403 Forbidden" },
    ],
    right: [
      { id: "wrong", text: "The email or password is wrong" },
      { id: "when", text: "How many seconds to wait before trying again" },
      { id: "slow", text: "This address is over its attempt limit" },
      { id: "denied", text: "You're signed in, but not allowed to do this" },
    ],
    pairs: { "429": "slow", retry: "when", "401": "wrong", "403": "denied" },
    explanation:
      "429 says “slow down” and Retry-After says for how long, so well-behaved clients back off instead of hammering. 401 is about who you are, 403 about what you may do.",
  },
  {
    id: "enumeration",
    kind: "choice",
    prompt: "What should the login form say when the email isn't registered?",
    options: [
      {
        id: "a",
        text: "“No account with this email”",
        why: "It's friendly, but it tells bots which emails exist, so they stop wasting guesses on the rest and focus on real accounts.",
      },
      {
        id: "b",
        text: "“Wrong email or password”, the same as for a wrong password",
        why: "Bots learn nothing from the reply. Also make both cases take about as long, or the timing gives the answer away.",
      },
      {
        id: "c",
        text: "Nothing: just reload the form",
        why: "Real people can't tell whether they mistyped or the site broke.",
      },
      {
        id: "d",
        text: "Offer to create an account with that email",
        why: "Useful on a sign-up page, but on login it reveals the same thing as answer a.",
      },
    ],
    correct: "b",
    explanation:
      "Account enumeration turns a blind attack into a targeted one. Give one message for both failures, keep the response time the same, and do the same on the password-reset page.",
  },
  {
    id: "rotation",
    kind: "choice",
    prompt: "The bots switch to 50,000 home addresses, each trying only 2 passwords an hour. Your per-address limit never fires. What still helps?",
    options: [
      {
        id: "a",
        text: "Lower the per-address limit to 1 an hour",
        why: "Real people who mistype would be locked out, and 50,000 × 1 is still plenty of guesses for the bots.",
      },
      {
        id: "b",
        text: "Limit attempts per account",
        why: "Credential stuffing tries each leaked pair about once per account, so a per-account counter never fills up. It helps against guessing many passwords for one account, which is a different attack.",
      },
      {
        id: "c",
        text: "Check logins against breach lists and ask for a second factor when one looks risky",
        why: "The pairs bots try come from breaches, so a match is a strong signal. Stepping up to MFA, or forcing a reset, stops the login even when the password is right, whatever address it comes from.",
      },
      {
        id: "d",
        text: "Block every address that ever failed a login",
        why: "Home addresses are shared and reassigned. You'd block real customers, and the bots move on to fresh addresses.",
      },
    ],
    correct: "c",
    explanation:
      "Per-address limits stop the cheap version of the attack. Against spread-out bots you add signals that don't depend on the address: breached-credential checks at login, device and bot signals, and a second factor for risky logins. Per-account limits still matter, but against password guessing, not stuffing.",
  },
];
