import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-helpers";
import { notFound, parseJsonBody } from "@/lib/api-helpers";
import { moveOrnament } from "@/lib/contest/tree-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ x: z.number().finite(), y: z.number().finite() });

/** Move one of the caller's ornaments. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const parsed = await parseJsonBody(req, schema);
  if (parsed.error) return parsed.error;
  const moved = await moveOrnament(auth.session.user.id, params.id, parsed.data.x, parsed.data.y);
  if (!moved) return notFound("No such ornament");
  return NextResponse.json({ ornament: moved });
}
