import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdminScope } from "@/lib/auth-helpers";
import { isSuperAdmin } from "@/lib/roles";
import { isUserInScope } from "@/lib/admin-scope";
import { buildCustomSessions, buildSessionsForGrade } from "@/lib/assessment-sessions";
import { assessorsOutsidePool } from "@/lib/assessor-suggestion";
import { resolveUserDivision } from "@/lib/user-division";
import { patchRequestSchema } from "@/lib/schemas";
import {
  badRequest,
  forbidden,
  notFound,
  parseJsonBody,
} from "@/lib/api-helpers";
import {
  notifyRequestApproved,
  notifyRequestRejected,
  notifyAssessorsAssigned,
} from "@/lib/notifications";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminScope();
  if (auth.error) return auth.error;

  const { id } = await params;
  const parsed = await parseJsonBody(req, patchRequestSchema);
  if (parsed.error) return parsed.error;
  const { status, assessorIds, assessorId, adminNotes, assessmentType, customSessions } =
    parsed.data;

  // Backwards-compat: accept either explicit array or single legacy id.
  const allAssessorIds = Array.from(
    new Set([...(assessorIds ?? []), ...(assessorId ? [assessorId] : [])])
  );

  const resolvedType: "GENERAL" | "PDP_CHECK" =
    assessmentType === "PDP_CHECK" ? "PDP_CHECK" : "GENERAL";

  const request = await prisma.assessmentRequest.findUnique({
    where: { id },
    include: { user: true },
  });
  if (!request) return notFound("Request not found");

  if (!(await isUserInScope(request.userId, auth.scope))) return forbidden();

  if (request.status !== "PENDING") {
    return badRequest("Request has already been processed");
  }

  const trimmedAdminNotes =
    typeof adminNotes === "string" ? adminNotes.trim() : "";

  if (status === "REJECTED" && !trimmedAdminNotes) {
    return badRequest("Comment is required when rejecting a request");
  }

  if (status === "APPROVED") {
    if (allAssessorIds.length === 0) {
      return badRequest("At least one assessor must be assigned");
    }
    if ((await assessorsOutsidePool(request.userId, allAssessorIds)).length > 0) {
      return badRequest(
        "Assessors must be assessors or managers from the employee's own division"
      );
    }

    // Either the approver's custom set or the division preset.
    const sessionTemplates = customSessions
      ? buildCustomSessions(customSessions)
      : await buildSessionsForGrade(
          request.grade,
          resolvedType,
          (await resolveUserDivision(request.userId))?.id ?? null
        );

    // Create assessment + participants + sessions + flip the request status
    // atomically.
    const updated = await prisma.$transaction(async (tx) => {
      const titlePrefix = resolvedType === "PDP_CHECK" ? "PDP review" : "Assessment";
      const assessment = await tx.assessment.create({
        data: {
          title: `${titlePrefix}: ${request.user.name}`,
          grade: request.grade,
          assessmentType: resolvedType,
          notes: request.notes,
          participants: {
            create: [
              { userId: request.userId, participantRole: "SUBJECT" },
              ...allAssessorIds.map((aid) => ({
                userId: aid,
                participantRole: "ASSESSOR" as const,
              })),
            ],
          },
        },
      });

      if (sessionTemplates.length > 0) {
        await tx.assessmentSession.createMany({
          data: sessionTemplates.map((t) => ({
            assessmentId: assessment.id,
            type: t.type,
            title: t.title,
            description: t.description ?? null,
            status: t.status as never,
            order: t.order,
            durationMin: t.durationMin,
          })),
        });
      }

      // Persist the assessor list on the request via the new join table; the
      // first ID is treated as primary, mirroring legacy `assessorId`.
      await tx.assessmentRequestAssessor.createMany({
        data: allAssessorIds.map((aid, idx) => ({
          requestId: id,
          assessorId: aid,
          isPrimary: idx === 0,
        })),
      });

      return tx.assessmentRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          assessmentType: resolvedType,
          assessment: { connect: { id: assessment.id } },
          adminNotes: trimmedAdminNotes || null,
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          assessors: {
            include: { assessor: { select: { id: true, name: true, email: true } } },
            orderBy: { isPrimary: "desc" },
          },
          assessment: { select: { id: true, title: true, status: true } },
        },
      });
    });

    if (updated.assessment) {
      await Promise.all([
        notifyRequestApproved(updated.user, updated.assessment.id),
        notifyAssessorsAssigned(
          updated.assessors.map((a) => a.assessor),
          updated.user.name,
          updated.assessment.id,
          {
            actingUserId: auth.session.user.id,
            space: request.chatSpaceName,
            grade: request.grade,
          }
        ),
      ]);
    }

    return NextResponse.json(updated);
  }

  // REJECTED
  const updated = await prisma.assessmentRequest.update({
    where: { id },
    data: { status: "REJECTED", adminNotes: trimmedAdminNotes },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  await notifyRequestRejected(updated.user, trimmedAdminNotes);

  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminScope();
  if (auth.error) return auth.error;

  const { id } = await params;

  const request = await prisma.assessmentRequest.findUnique({
    where: { id },
    select: { id: true, status: true, userId: true },
  });
  if (!request) return notFound("Request not found");

  if (!(await isUserInScope(request.userId, auth.scope))) return forbidden();

  // Rejected requests can be discarded by any admin in scope. A super-admin
  // may also drop a pending one (e.g. a duplicate or a mistake) without
  // deciding it first. Approved requests own an assessment we must not orphan.
  const deletable =
    request.status === "REJECTED" ||
    (request.status === "PENDING" && isSuperAdmin(auth.session.user));
  if (!deletable) {
    return badRequest(
      request.status === "PENDING"
        ? "Only a super admin can delete a pending request"
        : "Approved requests cannot be deleted"
    );
  }

  // AssessmentRequestAssessor rows cascade on delete (see schema).
  await prisma.assessmentRequest.delete({ where: { id } });

  return NextResponse.json({ success: true });
}
