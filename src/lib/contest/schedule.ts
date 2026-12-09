/**
 * When each contest day opens. Days open on consecutive working days at
 * 00:00 Minsk time (UTC+3, no DST), starting from the contest's start date.
 * A missed day stays open until the contest closes.
 *
 * Runtime env (server only, see docker-compose):
 *   CONTEST_START       YYYY-MM-DD, overrides the default start date
 *   CONTEST_UNLOCK_ALL  "true" opens every day with content (local testing)
 */

export const CONTEST_ID = "advent-2026";
export const CONTEST_TITLE = "Advent of System Design";
export const TOTAL_DAYS = 10;
const DEFAULT_START = "2026-12-14";
const OPEN_OFFSET = "+03:00";

export interface DaySlot {
  day: number;
  opensAt: Date;
}

/** Working days from `start` (YYYY-MM-DD), skipping Saturdays and Sundays. */
export function buildSchedule(start: string, total = TOTAL_DAYS): DaySlot[] {
  const [y, m, d] = start.split("-").map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  const slots: DaySlot[] = [];
  while (slots.length < total) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const iso = cursor.toISOString().slice(0, 10);
      slots.push({ day: slots.length + 1, opensAt: new Date(`${iso}T00:00:00${OPEN_OFFSET}`) });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return slots;
}

export function contestSchedule(): DaySlot[] {
  const start = process.env.CONTEST_START?.match(/^\d{4}-\d{2}-\d{2}$/) ? process.env.CONTEST_START : DEFAULT_START;
  return buildSchedule(start);
}

export const unlockAll = () => process.env.CONTEST_UNLOCK_ALL === "true";

export function isDayOpen(day: number, now = new Date(), schedule = contestSchedule()): boolean {
  if (unlockAll()) return true;
  const slot = schedule.find((s) => s.day === day);
  return Boolean(slot && slot.opensAt <= now);
}
