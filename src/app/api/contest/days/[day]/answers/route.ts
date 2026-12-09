import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-helpers";
import { errorJson, parseJsonBody } from "@/lib/api-helpers";
import { answerQuestion, checkDay } from "@/lib/contest/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  questionId: z.string().min(1).max(100),
  answer: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("choice"), optionId: z.string().min(1).max(50) }),
    z.object({ kind: z.literal("estimate"), value: z.number().finite() }),
    z.object({ kind: z.literal("matching"), pairs: z.record(z.string().max(50), z.string().max(50)) }),
  ]),
});

type Params = { params: { day: string } };

/** Answer one quiz question. The first answer is final; the reveal comes back either way. */
export async function POST(req: NextRequest, { params }: Params) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const day = Number(params.day);
  const gate = checkDay(day);
  if (!gate.ok) return errorJson(gate.status === 404 ? "NOT_FOUND" : "FORBIDDEN", gate.message, gate.status);
  const parsed = await parseJsonBody(req, schema);
  if (parsed.error) return parsed.error;

  const out = await answerQuestion(auth.session.user.id, day, parsed.data.questionId, parsed.data.answer);
  if (!out.ok) return errorJson(out.status === 404 ? "NOT_FOUND" : "BAD_REQUEST", out.message, out.status);
  return NextResponse.json({ reveal: out.reveal, alreadyAnswered: out.alreadyAnswered });
}
