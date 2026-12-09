import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-helpers";
import { errorJson, parseJsonBody } from "@/lib/api-helpers";
import { buyOrnament, loadTree } from "@/lib/contest/tree-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The caller's own tree and wallet. Nobody else's — totals stay private. */
export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  return NextResponse.json(await loadTree(auth.session.user.id));
}

const buySchema = z.object({ kind: z.string().min(1).max(40), color: z.string().max(40).nullable().default(null) });

/** Buy an ornament; it lands on a default spot, ready to be dragged. */
export async function POST(req: NextRequest) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const parsed = await parseJsonBody(req, buySchema);
  if (parsed.error) return parsed.error;
  const out = await buyOrnament(auth.session.user.id, parsed.data.kind, parsed.data.color ?? null);
  if (!out.ok) return errorJson(out.status === 409 ? "CONFLICT" : "BAD_REQUEST", out.message, out.status);
  return NextResponse.json({ ornament: out.ornament, wallet: out.wallet });
}
