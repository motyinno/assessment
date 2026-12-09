import type { DayMeta } from "../../types";

export const day02Meta: DayMeta = {
  day: 2,
  title: "Gift links",
  story: {
    from: "tom",
    message:
      "The thumbnails held — Maker Week brought in thousands of new listings and not one blank photo. Thank you! Next up: every wishlist now gets a short link people can paste anywhere, and a gift influencer with two million followers is sharing hers at 9:10 this morning. Please make sure the link opens, and that when she edits it, people land on the new page.",
  },
  brief:
    "Every Sleighbell wishlist gets a short link like sleigh.link/k3Xa9. Opening one looks the link up and redirects to the list. Design the lookup so a viral link doesn't take the database down, and an edited link takes people to its new target quickly.",
  doc: {
    intro:
      "Every Sleighbell wishlist gets a short link like sleigh.link/k3Xa9. Opening one looks the link up and redirects to the list. Design the lookup so a viral link doesn't take the database down, and an edited link takes people to its new target quickly.",
    diagram: [
      { title: "Shoppers", subtitle: "open sleigh.link/…", shape: "pill", edge: "GET" },
      { title: "API", subtitle: "redirect", edge: "lookup" },
      { title: "Database", subtitle: "code → target", shape: "db" },
    ],
    bullets: [
      "Redirects are read-heavy: a link is created once and opened thousands of times.",
      "A few links get most of the clicks. When one goes viral, it's the same key over and over.",
      "Makers can change where a link points. After an edit, people should land on the new page within a minute.",
    ],
    facts: [
      { label: "Short links", value: "100,000,000" },
      { label: "Link record", value: "~500 B" },
      { label: "Redirects per day", value: "500,000,000" },
      { label: "Peak redirects", value: "60,000 / s" },
    ],
  },
};
