import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminScope } from "@/lib/auth-helpers";
import { isUserInScope } from "@/lib/admin-scope";
import { buildSessionsForGrade } from "@/lib/assessment-sessions";
import { resolveUserDivision } from "@/lib/user-division";
import { forbidden, notFound } from "@/lib/api-helpers";

/**
 * The sessions approving this request would create by default — the
 * requester's division preset for their grade band and the given assessment
 * type (built-in defaults when the division has none). The review dialog shows
 * it and uses it as the starting point for a custom set.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminScope();
  if (auth.error) return auth.error;

  const { id } = await params;
  const typeParam = req.nextUrl.searchParams.get("assessmentType");
  const assessmentType: "GENERAL" | "PDP_CHECK" =
    typeParam === "PDP_CHECK" ? "PDP_CHECK" : "GENERAL";

  const request = await prisma.assessmentRequest.findUnique({
    where: { id },
    select: { userId: true, grade: true },
  });
  if (!request) return notFound("Request not found");
  if (!(await isUserInScope(request.userId, auth.scope))) return forbidden();

  const division = await resolveUserDivision(request.userId);
  const sessions = await buildSessionsForGrade(
    request.grade,
    assessmentType,
    division?.id ?? null
  );

  return NextResponse.json({
    assessmentType,
    divisionName: division?.name ?? null,
    sessions: sessions.map((s) => ({
      title: s.title ?? s.type,
      description: s.description ?? null,
      durationMin: s.durationMin,
    })),
  });
}
