import type { DayMeta } from "../../types";

export const day08Meta: DayMeta = {
  day: 8,
  title: "Last rush on call",
  story: {
    from: "gus",
    message:
      "Greetings from the on-call chair on the busiest shopping day of the year. Search is flying — but the recommendations team shipped a new \"people also gifted\" model last night, and their service has started hanging. It's taking our product pages down with it while half of Sleighbell does last-minute shopping. Help me keep the pages up while they find the bug.",
  },
  brief:
    "Every product page calls the recommendations service for its \"people also gifted\" block. When that service hangs, pages hang with it. Make a slow dependency cost you a missing block, not the whole page.",
  doc: {
    intro:
      "Every product page calls the recommendations service for its \"people also gifted\" block. When that service hangs, pages hang with it. Make a slow dependency cost you a missing block, not the whole page.",
    diagram: [
      { title: "Shoppers", subtitle: "open a product", shape: "pill", edge: "GET" },
      { title: "Product pages", subtitle: "200 threads per server", edge: "call" },
      { title: "Recommendations", subtitle: "people also gifted" },
    ],
    bullets: [
      "A page holds one thread from the moment it starts until recommendations answer.",
      "Threads in use = pages per second × seconds each page holds a thread (Little's law).",
      "Healthy recommendations answer in 60 ms, 13% take 250 ms and 3% stall for 1.5 s.",
      "From 9:20 to 9:45 recommendations calls never answer; the product page server kills any request still running after 30 seconds.",
    ],
    facts: [
      { label: "Product pages", value: "1,500 / s" },
      { label: "Own work per page", value: "80 ms" },
      { label: "Threads per server", value: "200" },
      { label: "Server request timeout", value: "30 s" },
    ],
  },
};
