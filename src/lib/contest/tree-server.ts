/**
 * Stars, the wallet and the tree. Stars are never stored as a number: they
 * are counted from quiz answers and passed builds, and spending is the sum of
 * what each ornament cost. Ranking uses stars earned, so decorating never
 * costs anyone their place.
 */
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { CONTEST_ID } from "./schedule";
import { defaultSpot, LIGHTS_Y, ornamentDef, priceOf, type Currency } from "./ornaments";
import { computeWallet, score, type GiftView, type Participant, type PlacedOrnament, type Wallet } from "./wallet";
import { loadGifts } from "./social-server";

export { computeWallet, score, type Participant, type PlacedOrnament, type Wallet } from "./wallet";

type Db = Prisma.TransactionClient | typeof prisma;

async function earnedOf(db: Db, userId: string) {
  const [star, gold] = await Promise.all([
    db.contestQuizAnswer.count({ where: { userId, contest: CONTEST_ID, correct: true } }),
    db.contestBuildResult.count({ where: { userId, contest: CONTEST_ID, passedAt: { not: null } } }),
  ]);
  return { star, gold };
}

const toPlaced = (o: { id: string; kind: string; color: string | null; x: number; y: number }): PlacedOrnament => ({
  id: o.id,
  kind: o.kind,
  color: o.color,
  x: o.x,
  y: o.y,
});

export interface OwnTree {
  wallet: Wallet;
  ornaments: PlacedOrnament[];
  gifts: GiftView[];
}

export async function loadTree(userId: string): Promise<OwnTree> {
  const [earned, rows, gifts] = await Promise.all([
    earnedOf(prisma, userId),
    prisma.contestOrnament.findMany({ where: { userId, contest: CONTEST_ID }, orderBy: { createdAt: "asc" } }),
    loadGifts(userId),
  ]);
  return { wallet: computeWallet(earned, rows), ornaments: rows.map(toPlaced), gifts };
}

export type BuyOutcome =
  | { ok: true; ornament: PlacedOrnament; wallet: Wallet }
  | { ok: false; status: 400 | 409; message: string };

export async function buyOrnament(userId: string, kind: string, color: string | null): Promise<BuyOutcome> {
  const def = ornamentDef(kind);
  if (!def) return { ok: false, status: 400, message: "No such ornament" };
  if (def.colors && !def.colors.some((c) => c.id === color)) return { ok: false, status: 400, message: "Pick a color" };
  if (!def.colors) color = null;

  return prisma.$transaction(async (tx) => {
    // One purchase at a time per user, so two tabs can't spend the same stars.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contest-wallet:${userId}`}))`;
    const rows = await tx.contestOrnament.findMany({ where: { userId, contest: CONTEST_ID } });
    const owned = rows.filter((r) => r.kind === kind).length;
    if (owned >= def.max) return { ok: false as const, status: 409 as const, message: `Your tree already has ${def.max} of these` };

    const price = priceOf(def, owned);
    const wallet = computeWallet(await earnedOf(tx, userId), rows);
    if (wallet.balance[def.currency] < price) {
      return { ok: false as const, status: 409 as const, message: `Not enough ${def.currency === "gold" ? "gold stars" : "stars"}` };
    }
    const spot = defaultSpot(def, def.place === "tree" ? rows.filter((r) => ornamentDef(r.kind)?.place === "tree").length : owned);
    const created = await tx.contestOrnament.create({
      data: { userId, contest: CONTEST_ID, kind, color, x: spot.x, y: spot.y, cost: price, currency: def.currency satisfies Currency },
    });
    return { ok: true as const, ornament: toPlaced(created), wallet: computeWallet(wallet.earned, [...rows, created]) };
  });
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Move an ornament; fixed ones stay put, strings of lights only move up and down. */
export async function moveOrnament(userId: string, id: string, x: number, y: number): Promise<PlacedOrnament | null> {
  const row = await prisma.contestOrnament.findFirst({ where: { id, userId, contest: CONTEST_ID } });
  if (!row) return null;
  const def = ornamentDef(row.kind);
  if (!def || def.place === "fixed") return toPlaced(row);
  const next = def.place === "row" ? { x: 0.5, y: clamp(y, LIGHTS_Y.min, LIGHTS_Y.max) } : { x: clamp(x, 0.02, 0.98), y: clamp(y, 0.03, 0.97) };
  const updated = await prisma.contestOrnament.update({ where: { id: row.id }, data: next });
  return toPlaced(updated);
}

// ── Super admin ───────────────────────────────────────────────────────────

/** Everyone who has played, best first: stars earned (gold counts as 3), then gold, then name. */
export async function loadParticipants(): Promise<Participant[]> {
  const [answers, builds, ornaments, gifts] = await Promise.all([
    prisma.contestQuizAnswer.findMany({ where: { contest: CONTEST_ID }, select: { userId: true, day: true, correct: true } }),
    prisma.contestBuildResult.findMany({ where: { contest: CONTEST_ID }, select: { userId: true, day: true, passedAt: true, runs: true } }),
    prisma.contestOrnament.findMany({ where: { contest: CONTEST_ID }, orderBy: { createdAt: "asc" } }),
    prisma.contestGift.findMany({
      where: { contest: CONTEST_ID },
      include: { from: { select: { id: true, name: true, photoFileName: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const ids = [...new Set([...answers.map((a) => a.userId), ...builds.map((b) => b.userId)])];
  if (!ids.length) return [];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, photoFileName: true } });

  const list = users.map((u): Participant => {
    const days: Participant["days"] = {};
    const day = (n: number) => (days[n] ??= { stars: 0, answered: 0, gold: false, runs: 0 });
    for (const a of answers) if (a.userId === u.id) {
      day(a.day).answered++;
      if (a.correct) day(a.day).stars++;
    }
    for (const b of builds) if (b.userId === u.id) {
      day(b.day).runs = b.runs;
      day(b.day).gold = Boolean(b.passedAt);
    }
    const mine = ornaments.filter((o) => o.userId === u.id);
    const wallet = computeWallet(
      {
        star: Object.values(days).reduce((s, d) => s + d.stars, 0),
        gold: Object.values(days).filter((d) => d.gold).length,
      },
      mine
    );
    return {
      userId: u.id,
      name: u.name,
      email: u.email,
      photoFileName: u.photoFileName,
      earned: wallet.earned,
      spent: wallet.spent,
      daysPlayed: Object.values(days).filter((d) => d.answered > 0).length,
      ornaments: mine.map(toPlaced),
      gifts: gifts
        .filter((g) => g.toUserId === u.id)
        .map((g) => ({ id: g.id, color: g.color, message: g.message, from: g.from, at: g.updatedAt.toISOString() })),
      days,
    };
  });
  return list.sort(
    (a, b) => score(b) - score(a) || b.earned.gold - a.earned.gold || a.name.localeCompare(b.name)
  );
}
