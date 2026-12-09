import type { DayMeta } from "../../types";

export const day07Meta: DayMeta = {
  day: 7,
  title: "Gift for dad under $50",
  story: {
    from: "nika",
    message:
      "Payments are clean again; the provider even asked how we handle their slow days. Three days to Christmas, and everyone's hunting for a gift for dad under $50. Search still runs as a LIKE query on the main database and already stutters on a quiet morning. Today's rush will finish it off — give me search that keeps up, without buying a cluster the size of a data center.",
  },
  brief:
    "Shoppers search Sleighbell's 2 million products as they type. Today the search box runs a LIKE query on the main database. Design search that answers every keystroke-driven request fast, survives the holiday rush and still shows current prices.",
  doc: {
    intro:
      "Shoppers search Sleighbell's 2 million products as they type. Today the search box runs a LIKE query on the main database. Design search that answers every keystroke-driven request fast, survives the holiday rush and still shows current prices.",
    diagram: [
      { title: "Search box", subtitle: "every keystroke", shape: "pill", edge: "GET" },
      { title: "API", subtitle: "api.app", edge: "LIKE '%q%'" },
      { title: "Main database", subtitle: "2M products", shape: "db" },
    ],
    bullets: [
      "A LIKE with a leading wildcard can't use a regular B-tree index, so every search reads every product.",
      "Most shoppers type the same first few letters: \"gi\", \"gif\", \"gift\".",
      "Sellers change prices all day, and a shopper who sees $45 in results shouldn't find $60 on the product page.",
    ],
    facts: [
      { label: "Products", value: "2,000,000" },
      { label: "Peak keystrokes", value: "3,000 / s" },
      { label: "Results after typing stops", value: "300 ms" },
      { label: "Price freshness", value: "60 s" },
    ],
  },
};
