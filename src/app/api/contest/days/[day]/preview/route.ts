import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-helpers";
import { errorJson, parseJsonBody } from "@/lib/api-helpers";
import { checkDay, previewBuild } from "@/lib/contest/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ choices: z.record(z.string().max(50), z.union([z.string().max(50), z.number()])) });

type Params = { params: { day: string } };

/**
 * Cost, diagram and the knobs that apply, for choices not yet replayed. The
 * build's code lives on the server only, so the browser asks here as knobs move.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const day = Number(params.day);
  const gate = checkDay(day);
  if (!gate.ok) return errorJson(gate.status === 404 ? "NOT_FOUND" : "FORBIDDEN", gate.message, gate.status);
  const parsed = await parseJsonBody(req, schema);
  if (parsed.error) return parsed.error;
  const preview = previewBuild(day, parsed.data.choices);
  if (!preview) return errorJson("BAD_REQUEST", "Invalid choices", 400);
  return NextResponse.json(preview);
}
