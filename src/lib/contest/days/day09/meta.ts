import type { DayMeta } from "../../types";

export const day09Meta: DayMeta = {
  day: 9,
  title: "Snowflake hunt",
  story: {
    from: "tom",
    message:
      "Merry Christmas Eve! The last rush is behind us, so today we play. At noon we launch Snowflake hunt: shoppers catch falling snowflakes on the site, and the town's total plus a live top ten go up on the homepage. Think of it as a dress rehearsal for the midnight sale — we expect 20,000 catches a second, and I've promised the press it updates in real time. Please don't let it freeze.",
  },
  brief:
    "Every catch adds one to the team total and one to the player's score, and the top ten is on screen live. Thousands of writes a second to the same counter is the trap: design how catches get counted so nothing waits on a single row.",
  doc: {
    intro:
      "Every catch adds one to the team total and one to the player's score, and the top ten is on screen live. Thousands of writes a second to the same counter is the trap: design how catches get counted so nothing waits on a single row.",
    diagram: [
      { title: "Players", subtitle: "catch snowflakes", shape: "pill", edge: "catch" },
      { title: "Game API", subtitle: "10 servers", edge: "UPDATE +1" },
      { title: "Postgres", subtitle: "team total + scores", shape: "db" },
    ],
    bullets: [
      "An UPDATE holds the row lock for about 2 ms, so one row takes at most 500 updates a second.",
      "Prizes are paid on what Postgres says: the team total lives there, and player scores must end up there too.",
      "The homepage shows the total and the top ten; a few seconds behind is fine.",
      "Losing more than a couple of seconds of catches in a crash would mean angry players.",
    ],
    facts: [
      { label: "Peak catches", value: "20,000 / s" },
      { label: "Before noon", value: "2,000 / s" },
      { label: "Players", value: "~100,000" },
      { label: "One row", value: "≤ 500 updates / s" },
    ],
  },
};
