import type { DayMeta } from "../../types";

export const day06Meta: DayMeta = {
  day: 6,
  title: "Charged twice",
  story: {
    from: "mila",
    message:
      "The deals push landed — and brought the busiest checkout morning we've ever had. Right in the middle of it the payment provider had a slow patch, and now my queue is full of people who clicked Pay once and got charged two or three times. Refunds are easy, trust is not — please make sure a slow provider never turns into double charges again.",
  },
  brief:
    "Checkout calls an external payment provider to charge the card. When the provider gets slow, calls time out, and whatever you do next decides whether shoppers pay once, twice or not at all. Design the timeouts and retries for a provider you don't control.",
  doc: {
    intro:
      "Checkout calls an external payment provider to charge the card. When the provider gets slow, calls time out, and whatever you do next decides whether shoppers pay once, twice or not at all. Design the timeouts and retries for a provider you don't control.",
    diagram: [
      { title: "Shopper", subtitle: "clicks Pay", shape: "pill", edge: "POST" },
      { title: "Checkout", subtitle: "api.app", edge: "charge" },
      { title: "Payment provider", subtitle: "external", shape: "pill" },
    ],
    bullets: [
      "A timeout tells you that you stopped waiting, not that the charge failed.",
      "The provider accepts an idempotency key: the same key twice returns the first result instead of charging again.",
      "When the provider struggles, every retry you send makes its day worse.",
    ],
    facts: [
      { label: "Payments", value: "20 / s" },
      { label: "Provider p50, normal", value: "300 ms" },
      { label: "Provider p50, slow", value: "2.5 s" },
      { label: "Slow patch", value: "10 min" },
    ],
  },
};
