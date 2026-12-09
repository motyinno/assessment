import type { Question } from "../../types";

/** Server-only: holds the answers. */
export const day05Quiz: Question[] = [
  {
    id: "send-time",
    kind: "estimate",
    prompt: "The provider accepts 5,000 pushes a second. At best, how many minutes does it take to send one push to each of 3,000,000 users?",
    unit: "min",
    answer: 3_000_000 / 5000 / 60,
    tolerance: 0.1,
    placeholder: "e.g. 20",
    helpers: [{ label: "seconds → minutes", op: "÷", value: 60 }],
    explanation:
      "3,000,000 ÷ 5,000 = 600 seconds, so 10 minutes — and that's running flat out at the limit, with no room for password resets. In practice you plan for a bit less, so a 15-minute deadline needs about 3,333 a second.",
  },
  {
    id: "fan-out",
    kind: "choice",
    prompt: "Tom clicks send. Where should the 3 million individual pushes be created?",
    options: [
      {
        id: "a",
        text: "In the request behind Tom's button, looping over all users",
        why: "The request runs for minutes, times out halfway, and nobody knows which users already got it. Clicking again sends duplicates.",
      },
      {
        id: "b",
        text: "In a background fan-out job that pages through the audience and enqueues batches",
        why: "The click just records the campaign. The job walks the audience in pages, remembers where it stopped, and can resume after a crash without starting over.",
      },
      {
        id: "c",
        text: "Each sender loads the whole audience and sends to everyone",
        why: "Every sender sends the same 3 million pushes, so users get one copy per sender.",
      },
      {
        id: "d",
        text: "Users' apps poll for new campaigns every minute",
        why: "3 million phones asking every minute is 50,000 requests a second for nothing most of the time, and closed apps never ask at all.",
      },
    ],
    correct: "b",
    explanation:
      "One action becoming millions of messages is fan-out. Do it in a resumable background job that writes to a queue, so the click is instant and a crash loses nothing.",
  },
  {
    id: "duplicates",
    kind: "estimate",
    prompt:
      "Your queue delivers at least once: after sender crashes mid-batch, 0.1% of the campaign's pushes are delivered twice. How many of the 3,000,000 users get the deal twice?",
    unit: "users",
    answer: 3_000_000 * 0.001,
    tolerance: 0.1,
    placeholder: "e.g. 500",
    helpers: [{ label: "percent → share", op: "÷", value: 100 }],
    explanation:
      "0.1% of 3 million is 3,000 people with a double buzz. A small share is still a big number at this scale — which is why senders check a dedupe key, like campaign id + user id, in their own store before sending. Push providers won't do it for you (FCM collapse keys only replace a push that hasn't been delivered yet, and APNs collapse ids replace what's on screen but the phone still buzzes again — neither stops a duplicate send), and a crash between the send and recording it can still slip a duplicate through.",
  },
  {
    id: "unsubscribed",
    kind: "choice",
    prompt: "A user turns off deal notifications at 10:03. Their push is still in the queue. What should happen?",
    options: [
      {
        id: "a",
        text: "Send it — the audience was fixed when Tom clicked",
        why: "The user just said no and gets a deal push two minutes later. That's how people end up turning off all notifications, resets included.",
      },
      {
        id: "b",
        text: "The sender checks the user's settings right before sending",
        why: "The queue says who was in the audience; the settings say who still wants it. A quick lookup at send time respects the latest choice.",
      },
      {
        id: "c",
        text: "Search the queue and delete that user's push",
        why: "Queues aren't built for lookups by user. With millions of messages this is slow, and the push may already be in a sender's batch.",
      },
      {
        id: "d",
        text: "Rebuild the whole campaign without them",
        why: "Restarting 3 million pushes for one user resends to everyone already reached.",
      },
    ],
    correct: "b",
    explanation:
      "Anything that can change while a message waits — consent, a deleted account, a fresh device token — is checked at send time, not at enqueue time.",
  },
  {
    id: "parts",
    kind: "matching",
    prompt: "Match each tool to the problem it solves.",
    left: [
      { id: "dlq", text: "Dead letter queue" },
      { id: "priority", text: "Separate priority queue" },
      { id: "backoff", text: "Backoff on 429" },
      { id: "dedupe", text: "Dedupe key" },
    ],
    right: [
      { id: "wait", text: "Password resets don't wait behind a campaign" },
      { id: "poison", text: "A push that keeps failing is set aside for a look later" },
      { id: "twice", text: "A retried push doesn't reach the user twice" },
      { id: "slow", text: "When the provider pushes back, send slower instead of harder" },
    ],
    pairs: { dlq: "poison", priority: "wait", backoff: "slow", dedupe: "twice" },
    explanation:
      "Each one handles a different way a big send goes wrong: urgent work stuck in line, poison messages, a provider saying slow down, and at-least-once delivery repeating itself.",
  },
  {
    id: "local-time",
    kind: "choice",
    prompt: "Tom now wants the push at 10:00 in each user's local time. How do you send it?",
    options: [
      {
        id: "a",
        text: "Send at 10:00 UTC to everyone",
        why: "That's 2 a.m. in California and 7 p.m. in Tokyo. Not what Tom asked for.",
      },
      {
        id: "b",
        text: "Group users by time zone and schedule one fan-out per zone",
        why: "Each zone's batch starts at its own 10:00. The load is spread over the day too, so no single hour has all 3 million.",
      },
      {
        id: "c",
        text: "Put every push in the queue now with a delay until its 10:00",
        why: "Millions of messages sit in the queue for hours, and any change to the campaign means finding and fixing all of them.",
      },
      {
        id: "d",
        text: "Let each phone show it at 10:00 local",
        why: "Only if the app is installed, online and the OS lets it schedule — and you still have to deliver every push early to every phone.",
      },
    ],
    correct: "b",
    explanation:
      "Bucket by time zone and run a scheduled fan-out per bucket. As a bonus, the biggest zone, not the whole user base, sets your peak rate.",
  },
];
