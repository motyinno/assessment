/** Wallet maths and shapes shared by the server and the browser. Client-safe. */

export interface Wallet {
  earned: { star: number; gold: number };
  spent: { star: number; gold: number };
  balance: { star: number; gold: number };
}

export interface PlacedOrnament {
  id: string;
  kind: string;
  color: string | null;
  x: number;
  y: number;
}

export function computeWallet(earned: Wallet["earned"], paid: Array<{ cost: number; currency: string }>): Wallet {
  const spent = { star: 0, gold: 0 };
  for (const p of paid) if (p.currency === "star" || p.currency === "gold") spent[p.currency] += p.cost;
  return { earned, spent, balance: { star: earned.star - spent.star, gold: earned.gold - spent.gold } };
}

export interface Participant {
  userId: string;
  name: string;
  email: string;
  photoFileName: string | null;
  earned: { star: number; gold: number };
  spent: { star: number; gold: number };
  /** Days with at least one answer. */
  daysPlayed: number;
  ornaments: PlacedOrnament[];
  gifts: GiftView[];
  /** Per day: stars from the quiz, and whether the build passed. */
  days: Record<number, { stars: number; answered: number; gold: boolean; runs: number }>;
}

/** A colleague's signed present under someone's tree. */
export interface GiftView {
  id: string;
  color: string;
  message: string;
  from: { id: string; name: string; photoFileName: string | null };
  /** ISO time of the last edit. */
  at: string;
}

export const GIFT_MESSAGE_MAX = 280;

/** Ranking score: a gold star is worth three stars. */
export const score = (p: { earned: { star: number; gold: number } }) => p.earned.star + 3 * p.earned.gold;
