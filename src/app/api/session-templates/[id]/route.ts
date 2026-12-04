import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-helpers";
import { assertCanEditDivision } from "@/lib/user-division";
import { patchSessionTemplateSchema } from "@/lib/schemas";
import { badRequest, notFound, parseJsonBody } from "@/lib/api-helpers";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = params;
  const existing = await prisma.sessionTemplate.findUnique({ where: { id } });
  if (!existing) return notFound("Session template not found");

  const scopeError = await assertCanEditDivision(auth.session.user, existing.departmentId);
  if (scopeError) return scopeError;

  const parsed = await parseJsonBody(req, patchSessionTemplateSchema);
  if (parsed.error) return parsed.error;

  const data: Record<string, unknown> = {};
  if (parsed.data.title !== undefined) data.title = parsed.data.title;
  if (parsed.data.description !== undefined)
    data.description = parsed.data.description?.trim() || null;
  if (parsed.data.order !== undefined) data.order = parsed.data.order;
  if (parsed.data.durationMin !== undefined)
    data.durationMin = parsed.data.durationMin;
  if (parsed.data.enabled !== undefined) data.enabled = parsed.data.enabled;

  const updated = await prisma.sessionTemplate.update({ where: { id }, data });
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = params;
  const existing = await prisma.sessionTemplate.findUnique({ where: { id } });
  if (!existing) return notFound("Session template not found");

  const scopeError = await assertCanEditDivision(auth.session.user, existing.departmentId);
  if (scopeError) return scopeError;

  // A preset with no rows falls back to the built-in defaults (and the admin
  // page re-creates them), so deleting the last session would silently undo
  // itself. Turning it off is the honest way to change it.
  const siblings = await prisma.sessionTemplate.count({
    where: {
      departmentId: existing.departmentId,
      assessmentType: existing.assessmentType,
      gradeBand: existing.gradeBand,
    },
  });
  if (siblings <= 1) {
    return badRequest("A preset needs at least one session — rename or edit this one instead");
  }

  await prisma.sessionTemplate.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
