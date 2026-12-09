import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-helpers";
import { errorJson, parseJsonBody } from "@/lib/api-helpers";
import { checkDay, runBuild } from "@/lib/contest/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ choices: z.record(z.string().max(50), z.union([z.string().max(50), z.number()])) });

type Params = { params: { day: string } };

/** Replay the day's scenario with these choices; the server's run is the one that counts. */
export async function POST(req: NextRequest, { params }: Params) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const day = Number(params.day);
  const gate = checkDay(day);
  if (!gate.ok) return errorJson(gate.status === 404 ? "NOT_FOUND" : "FORBIDDEN", gate.message, gate.status);
  const parsed = await parseJsonBody(req, schema);
  if (parsed.error) return parsed.error;

  const out = await runBuild(auth.session.user.id, day, parsed.data.choices);
  if (!out.ok) return errorJson(out.status === 403 ? "FORBIDDEN" : "BAD_REQUEST", out.message, out.status);
  return NextResponse.json({ result: out.result, passedAt: out.passedAt, firstPass: out.firstPass });
}
