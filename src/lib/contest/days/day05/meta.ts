import type { DayMeta } from "../../types";

export const day05Meta: DayMeta = {
  day: 5,
  title: "Twelve days of deals",
  story: {
    from: "tom",
    message:
      "Orders show up the moment they're placed now, and Mila's team finally had lunch. Big one today: at 10:00 sharp the \"Twelve days of deals\" push goes to every Sleighbell user, all 3 million of them. Last year half of it bounced and password resets got stuck behind it for an hour. Let's make it land this time!",
  },
  brief:
    "Sleighbell sends push notifications through an external provider: password resets and order updates all day, and now and then a campaign to every user. Design how pushes are queued and sent so a campaign goes out fast without delaying the messages people are waiting for.",
  doc: {
    intro:
      "Sleighbell sends push notifications through an external provider: password resets and order updates all day, and now and then a campaign to every user. Design how pushes are queued and sent so a campaign goes out fast without delaying the messages people are waiting for.",
    diagram: [
      { title: "Campaign tool", subtitle: "Tom clicks send", shape: "pill", edge: "fan out" },
      { title: "Push queue", subtitle: "one push per user", shape: "queue", edge: "pull" },
      { title: "Senders", subtitle: "call the provider", edge: "send" },
      { title: "Push provider", subtitle: "rate-limited", shape: "pill" },
    ],
    bullets: [
      "A campaign is one click for Tom and 3 million separate pushes for the system.",
      "Transactional pushes (password resets, order updates) are small in number but someone is staring at the screen waiting for them.",
      "The provider counts every push against one per-second limit and answers 429 above it.",
    ],
    facts: [
      { label: "Campaign audience", value: "3,000,000" },
      { label: "Provider limit", value: "5,000 / s" },
      { label: "Transactional pushes", value: "50 / s" },
      { label: "Campaign deadline", value: "15 min" },
    ],
  },
};
