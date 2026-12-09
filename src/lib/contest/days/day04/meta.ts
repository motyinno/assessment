import type { DayMeta } from "../../types";

export const day04Meta: DayMeta = {
  day: 4,
  title: "Where is my order",
  story: {
    from: "mila",
    message:
      "Logins are calm again, thank you — and the corporate office never noticed a thing. Now my queue has a new kind of ticket: customers place an order, open “My orders”, and it isn't there. Most of them order again, so we're refunding duplicates too. It started when we moved reads to the new replicas last week. The holiday sale opens at 9:10 today, so please sort it out before then.",
  },
  brief:
    "Sleighbell's database has one primary that takes every write and replicas that copy it, normally about 0.2 s behind and sometimes far more. Reads are spread across the replicas to take load off the primary. Decide how many replicas to run and which reads must stay on the primary, so customers always see what they just did.",
  doc: {
    intro:
      "Sleighbell's database has one primary that takes every write and replicas that copy it, normally about 0.2 s behind and sometimes far more. Reads are spread across the replicas to take load off the primary. Decide how many replicas to run and which reads must stay on the primary, so customers always see what they just did.",
    diagram: [
      { title: "Customers", subtitle: "order, then check", shape: "pill", edge: "HTTP" },
      { title: "App servers", subtitle: "route queries", edge: "writes" },
      { title: "Primary", subtitle: "every write", shape: "db", edge: "replicates" },
      { title: "Replicas", subtitle: "~0.2 s behind", shape: "db" },
    ],
    bullets: [
      "Replication is asynchronous: the primary confirms a write before the replicas have it.",
      "Healthy replicas trail by a fraction of a second, but a big transaction, a long query or an overloaded replica can put them seconds or minutes behind.",
      "Customers don't mind seeing someone else's stock count a few seconds late. They do mind their own order vanishing.",
    ],
    facts: [
      { label: "Page reads, peak", value: "4,000 / s" },
      { label: "Orders, peak", value: "300 / s" },
      { label: "Replica lag", value: "~0.2 s, spikes to 20 s" },
      { label: "Orders table", value: "50,000,000 rows" },
    ],
  },
};
