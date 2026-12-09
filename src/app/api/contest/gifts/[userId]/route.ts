import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-helpers";
import { errorJson, parseJsonBody } from "@/lib/api-helpers";
import { removeGift, saveGift } from "@/lib/contest/social-server";
import { GIFT_MESSAGE_MAX } from "@/lib/contest/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const giftSchema = z.object({
  message: z.string().max(GIFT_MESSAGE_MAX * 2),
  color: z.string().max(40),
});

/** Leave (or rewrite) your present under a colleague's tree. */
export async function PUT(req: NextRequest, { params }: { params: { userId: string } }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { userId } = params;
  const parsed = await parseJsonBody(req, giftSchema);
  if (parsed.error) return parsed.error;
  const out = await saveGift(auth.session.user, userId, parsed.data.message, parsed.data.color);
  if (!out.ok) return errorJson(out.status === 403 ? "FORBIDDEN" : "BAD_REQUEST", out.message, out.status);
  return NextResponse.json({ gift: out.gift });
}

/** Take your present back. */
export async function DELETE(_req: NextRequest, { params }: { params: { userId: string } }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const { userId } = params;
  await removeGift(auth.session.user.id, userId);
  return NextResponse.json({ ok: true });
}
