import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-helpers";
import { resolveEditableDivision } from "@/lib/user-division";
import { createSessionTemplateSchema } from "@/lib/schemas";
import { badRequest, conflict, parseJsonBody } from "@/lib/api-helpers";
import { ensureDefaultSessionTemplates, slugifySessionKey } from "@/lib/assessment-sessions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const requestedDepartmentId = req.nextUrl.searchParams.get("departmentId");
  const division = await resolveEditableDivision(auth.session.user, requestedDepartmentId);
  if (division.error) return division.error;

  // Show admins what new assessments actually get: a division (or a grade
  // band within it) with no rows falls back to built-in defaults, so write
  // those defaults as editable rows instead of rendering an empty page.
  if (division.departmentId) await ensureDefaultSessionTemplates(division.departmentId);

  const templates = await prisma.sessionTemplate.findMany({
    where: { departmentId: division.departmentId },
    orderBy: [
      { assessmentType: "asc" },
      { gradeBand: "asc" },
      { order: "asc" },
    ],
  });
  return NextResponse.json(templates);
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(req, createSessionTemplateSchema);
  if (parsed.error) return parsed.error;
  const {
    assessmentType,
    gradeBand,
    title,
    description,
    order,
    durationMin,
    enabled,
    departmentId: requestedDepartmentId,
  } = parsed.data;
  const key = parsed.data.key?.trim() || slugifySessionKey(title);

  const division = await resolveEditableDivision(auth.session.user, requestedDepartmentId ?? null);
  if (division.error) return division.error;

  try {
    const created = await prisma.sessionTemplate.create({
      data: {
        departmentId: division.departmentId,
        assessmentType,
        gradeBand,
        key,
        title,
        description: description?.trim() || null,
        order,
        durationMin,
        enabled: enabled ?? true,
      },
    });
    return NextResponse.json(created, { status: 201 });
  } catch (e) {
    if (
      e &&
      typeof e === "object" &&
      "code" in e &&
      (e as { code?: string }).code === "P2002"
    ) {
      return conflict(
        "A session with this key already exists for that department, grade band, and type"
      );
    }
    return badRequest("Failed to create session template");
  }
}
