/**
 * The season's storyline. Every day is a day at Sleighbell, a young
 * marketplace for handmade gifts going into its first holiday season; the
 * player has just joined its platform team. Each day opens with a message
 * from one of the cast (DayMeta.story), and the tasks grow with the company.
 * Client-safe: plain text only.
 */

export const STORY = {
  company: "Sleighbell",
  tagline: "a marketplace for handmade gifts",
  intro:
    "You've just joined the platform team at Sleighbell, a young marketplace for handmade gifts, right before its first holiday season. Every working day until the New Year sale something new lands on your desk. Get it right and the season goes smoothly.",
  outro:
    "We made it. Midnight came and went and Sleighbell had its best night ever: pages fast, not one order lost, and Gus's pager stayed quiet. Mila's team spent the morning answering thank-you emails, and Tom is already planning next season. Everything that held tonight, you built this month. Thank you — and happy New Year!",
  cast: {
    nika: { name: "Nika Frost", role: "CTO", initials: "NF" },
    tom: { name: "Tom Elfsson", role: "Head of marketing", initials: "TE" },
    mila: { name: "Mila Snow", role: "Support lead", initials: "MS" },
    gus: { name: "Gus Holly", role: "On-call SRE", initials: "GH" },
  },
} as const;

export type CastId = keyof typeof STORY.cast;

/**
 * The arc, day by day — what each day is about and who opens it. Content in
 * days/dayNN must match this.
 */
export const ARC: Record<number, { title: string; from: CastId; idea: string }> = {
  1: { title: "Photo thumbnails", from: "nika", idea: "Maker Week opens the season; uploads jump tenfold. A queue levels the spike." },
  2: { title: "Gift links", from: "tom", idea: "Wishlists get short links; an influencer shares hers and one link goes viral. Caching and TTL." },
  3: { title: "Login under attack", from: "gus", idea: "Bots stuff passwords into accounts with gift-card balances; whole offices share one IP. Rate limiting." },
  4: { title: "Where is my order", from: "mila", idea: "Customers don't see the order they just placed. Read replicas, replication lag, read-your-writes." },
  5: { title: "Twelve days of deals", from: "tom", idea: "A push to 3 million users while password resets must stay instant. Fan-out, priorities, provider limits." },
  6: { title: "Charged twice", from: "mila", idea: "The payment provider slows down and retries double-charge people. Timeouts, idempotency, backoff with jitter." },
  7: { title: "Gift for dad under $50", from: "nika", idea: "Search as you type over 2 million products for last-minute shoppers. Search index, debounce, prefix cache." },
  8: { title: "Christmas Eve on call", from: "gus", idea: "The recommendations service hangs and takes product pages with it. Timeouts, bulkheads, circuit breaker, fallback." },
  9: { title: "Snowflake hunt", from: "tom", idea: "A game with a live leaderboard: 20,000 points a second on one counter. Hot keys, sharded counters, write buffering." },
  10: { title: "Midnight sale", from: "nika", idea: "Traffic jumps fifteenfold at midnight. Autoscaling lag, warm pools, CDN, a queue for orders — everything together." },
};
