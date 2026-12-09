/**
 * The social side of the tree: colleagues in the same division can look at
 * each other's trees and leave one signed present each. Trees show ornaments
 * and presents only — never stars, which stay private to the owner.
 */
import prisma from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/roles";
import { CONTEST_ID } from "./schedule";
import { PRESENT_COLORS } from "./ornaments";
import { GIFT_MESSAGE_MAX, type GiftView, type PlacedOrnament } from "./wallet";

type Viewer = { id: string; role?: string | null; isSuperAdmin?: boolean | null };

const giftInclude = { from: { select: { id: true, name: true, photoFileName: true } } } as const;

function toGiftView(g: {
  id: string;
  color: string;
  message: string;
  updatedAt: Date;
  from: { id: string; name: string; photoFileName: string | null };
}): GiftView {
  return { id: g.id, color: g.color, message: g.message, from: g.from, at: g.updatedAt.toISOString() };
}

export async function loadGifts(toUserId: string): Promise<GiftView[]> {
  const rows = await prisma.contestGift.findMany({
    where: { toUserId, contest: CONTEST_ID },
    include: giftInclude,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toGiftView);
}

/**
 * Who may look at (and leave a present under) someone's tree: colleagues in
 * the same division, and the super admin. Your own tree is the editor, not
 * this view.
 */
export async function canVisit(viewer: Viewer, ownerId: string): Promise<boolean> {
  if (viewer.id === ownerId) return false;
  const [me, owner] = await Promise.all([
    prisma.user.findUnique({ where: { id: viewer.id }, select: { divisionId: true } }),
    prisma.user.findUnique({ where: { id: ownerId }, select: { divisionId: true, isArchived: true } }),
  ]);
  if (!owner) return false;
  if (isSuperAdmin(viewer)) return true;
  return !owner.isArchived && !!me?.divisionId && me.divisionId === owner.divisionId;
}

export interface Colleague {
  id: string;
  name: string;
  photoFileName: string | null;
  jobTitle: string | null;
  ornaments: number;
  gifts: number;
  /** The viewer already left a present under this tree. */
  gaveGift: boolean;
}

/** Everyone in the viewer's division, trees with ornaments first. */
export async function loadColleagues(userId: string): Promise<{ division: string | null; list: Colleague[] }> {
  const me = await prisma.user.findUnique({
    where: { id: userId },
    select: { divisionId: true, division: { select: { name: true } } },
  });
  if (!me?.divisionId) return { division: null, list: [] };
  const users = await prisma.user.findMany({
    where: { divisionId: me.divisionId, isArchived: false, hrmDismissed: false, id: { not: userId } },
    select: { id: true, name: true, photoFileName: true, jobTitle: true },
    orderBy: { name: "asc" },
  });
  const ids = users.map((u) => u.id);
  const [ornaments, gifts, mine] = await Promise.all([
    prisma.contestOrnament.groupBy({ by: ["userId"], where: { contest: CONTEST_ID, userId: { in: ids } }, _count: true }),
    prisma.contestGift.groupBy({ by: ["toUserId"], where: { contest: CONTEST_ID, toUserId: { in: ids } }, _count: true }),
    prisma.contestGift.findMany({ where: { contest: CONTEST_ID, fromUserId: userId }, select: { toUserId: true } }),
  ]);
  const oCount = new Map(ornaments.map((o) => [o.userId, o._count]));
  const gCount = new Map(gifts.map((g) => [g.toUserId, g._count]));
  const gave = new Set(mine.map((g) => g.toUserId));
  const list = users.map((u) => ({
    ...u,
    ornaments: oCount.get(u.id) ?? 0,
    gifts: gCount.get(u.id) ?? 0,
    gaveGift: gave.has(u.id),
  }));
  list.sort((a, b) => Number(b.ornaments > 0) - Number(a.ornaments > 0) || a.name.localeCompare(b.name));
  return { division: me.division?.name ?? null, list };
}

export interface TreeVisit {
  owner: { id: string; name: string; photoFileName: string | null };
  ornaments: PlacedOrnament[];
  gifts: GiftView[];
  /** The viewer's own present under this tree, if any. */
  mine: GiftView | null;
}

export async function loadVisit(viewerId: string, ownerId: string): Promise<TreeVisit | null> {
  const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { id: true, name: true, photoFileName: true } });
  if (!owner) return null;
  const [rows, gifts] = await Promise.all([
    prisma.contestOrnament.findMany({ where: { userId: ownerId, contest: CONTEST_ID }, orderBy: { createdAt: "asc" } }),
    loadGifts(ownerId),
  ]);
  return {
    owner,
    ornaments: rows.map((o) => ({ id: o.id, kind: o.kind, color: o.color, x: o.x, y: o.y })),
    gifts,
    mine: gifts.find((g) => g.from.id === viewerId) ?? null,
  };
}

export type GiftOutcome = { ok: true; gift: GiftView } | { ok: false; status: 400 | 403; message: string };

/** Leave a present, or rewrite the one already there. */
export async function saveGift(viewer: Viewer, toUserId: string, message: string, color: string): Promise<GiftOutcome> {
  const text = message.trim();
  if (!text) return { ok: false, status: 400, message: "Write a few words" };
  if (text.length > GIFT_MESSAGE_MAX) return { ok: false, status: 400, message: `Keep it under ${GIFT_MESSAGE_MAX} characters` };
  if (!PRESENT_COLORS.some((c) => c.id === color)) return { ok: false, status: 400, message: "Pick a wrapping color" };
  if (!(await canVisit(viewer, toUserId))) return { ok: false, status: 403, message: "You can only leave presents for colleagues in your division" };
  const row = await prisma.contestGift.upsert({
    where: { fromUserId_toUserId_contest: { fromUserId: viewer.id, toUserId, contest: CONTEST_ID } },
    create: { fromUserId: viewer.id, toUserId, contest: CONTEST_ID, message: text, color },
    update: { message: text, color },
    include: giftInclude,
  });
  return { ok: true, gift: toGiftView(row) };
}

/** Take your present back. */
export async function removeGift(fromUserId: string, toUserId: string): Promise<boolean> {
  const { count } = await prisma.contestGift.deleteMany({ where: { fromUserId, toUserId, contest: CONTEST_ID } });
  return count > 0;
}
