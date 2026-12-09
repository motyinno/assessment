import type { DayMeta } from "../../types";

export const day10Meta: DayMeta = {
  day: 10,
  title: "Midnight sale",
  story: {
    from: "nika",
    message:
      "Merry Christmas — and this is it: the midnight sale. Thumbnails, links, logins, replicas, pushes, payments, search, breakers, counters: tonight all of it runs at once. Tom's countdown is on every screen, Mila has support on standby, and Gus has the coffee on. Traffic jumps fifteenfold at 00:00 and we can see the cliff coming, so let's be ready before it. See you at midnight — and thank you for being on this team.",
  },
  brief:
    "At midnight Sleighbell's sale opens and traffic jumps fifteenfold in two minutes, with a rush of orders on top. Autoscaling alone is too slow for a cliff you can see coming. Put together the edge, the servers and the order path so nothing breaks at 00:00.",
  doc: {
    intro:
      "At midnight Sleighbell's sale opens and traffic jumps fifteenfold in two minutes, with a rush of orders on top. Autoscaling alone is too slow for a cliff you can see coming. Put together the edge, the servers and the order path so nothing breaks at 00:00.",
    diagram: [
      { title: "Shoppers", subtitle: "midnight sale", shape: "pill", edge: "HTTPS" },
      { title: "Web servers", subtitle: "autoscaled", edge: "write order" },
      { title: "Orders database", subtitle: "1,200 orders/s", shape: "db" },
    ],
    bullets: [
      "The sale starts at exactly 00:00 and everyone knows it: the countdown has been on the homepage all week.",
      "A new server takes 4 minutes to boot from scratch; the autoscaler only reacts to load it has already seen.",
      "Most of the traffic is catalog and product pages that are the same for every shopper — all but the prices, which change at 00:00.",
      "An order only has to be saved within a few minutes; failing it at checkout loses the sale.",
    ],
    facts: [
      { label: "Before midnight", value: "2,000 req/s" },
      { label: "At 00:02", value: "30,000 req/s" },
      { label: "Order rush", value: "2,400 / s for 4 min" },
      { label: "Per server", value: "250 req/s" },
    ],
  },
};
