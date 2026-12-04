"use client";

import { Fragment, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AssessorCombobox } from "@/components/assessor-combobox";
import { AssessmentProgress } from "@/components/assessment-progress";
import {
  SESSION_TYPE_LABELS,
  SESSION_STATUS_LABELS,
  ASSESSMENT_TYPE_LABELS,
} from "@/lib/assessment-sessions";
import { gradeLabel } from "@/lib/grades";
import { apiErrorMessage } from "@/lib/api-error";
import { AssessmentMatrix } from "@/components/assessment-matrix";
import { InterviewPrepCard } from "@/components/interview-prep-card";
import { cn } from "@/lib/utils";
import { PageLoader } from "@/components/brand/page-loader";

const statusLabels: Record<string, string> = {
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

const statusVariants: Record<string, "default" | "secondary" | "destructive" | "outline" | "success" | "info" | "warning"> = {
  PLANNED: "warning",
  IN_PROGRESS: "info",
  COMPLETED: "success",
  CANCELLED: "destructive",
};

function SessionStatusIcon({ status }: { status: string }) {
  const base = "w-9 h-9 rounded-full flex items-center justify-center shrink-0";
  if (status === "COMPLETED") {
    return (
      <div className={cn(base, "bg-success/15 text-success ring-1 ring-success/20")}>
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
    );
  }
  if (status === "IN_PROGRESS") {
    return (
      <div className={cn(base, "bg-info/15 text-info ring-1 ring-info/20")}>
        <span className="w-2 h-2 rounded-full bg-info animate-pulse" />
      </div>
    );
  }
  if (status === "SKIPPED") {
    return (
      <div className={cn(base, "bg-muted text-muted-foreground")}>
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </div>
    );
  }
  return (
    <div className={cn(base, "bg-muted text-muted-foreground")}>
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
      </svg>
    </div>
  );
}

function SessionStatusBadge({ status }: { status: string }) {
  const variant =
    status === "COMPLETED"
      ? "success"
      : status === "IN_PROGRESS"
        ? "info"
        : status === "SKIPPED"
          ? "outline"
          : "outline";
  return (
    <Badge variant={variant} className="mt-0.5">
      {SESSION_STATUS_LABELS[status] || status}
    </Badge>
  );
}

interface SessionInfo {
  id: string;
  type: string;
  title?: string | null;
  description?: string | null;
  status: string;
  order: number;
  durationMin: number;
  assessorId: string | null;
  assessorName: string | null;
  startedAt: string | null;
  completedAt: string | null;
  notes: string | null;
  meetingLink: string | null;
  meetingScheduledAt: string | null;
  recordingLink: string | null;
  meetStartedAt: string | null;
  meetEndedAt: string | null;
}

interface Assessment {
  id: string;
  title: string;
  status: string;
  grade: string;
  assessmentType: string;
  aiFeedback: string | null;
  reviewStatus: string;
  gradeUpgraded?: boolean;
  newGrade?: string | null;
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  scheduledAt: string | null;
  completedAt: string | null;
  notes: string | null;
  createdAt: string;
  participants: Array<{
    id: string;
    participantRole: string;
    assignedSections: string | null;
    user: {
      id: string;
      name: string;
      email: string;
      managerId?: string | null;
      divisionId?: string | null;
      isArchived?: boolean;
      jobTitle?: string | null;
    };
  }>;
  results: Array<{
    id: string;
    category: string;
    score: number | null;
    comment: string | null;
  }>;
  pdps: Array<{
    id: string;
    fileName: string;
    createdAt: string;
    driveLink: string | null;
    user: { id: string; name: string };
  }>;
  sessions: SessionInfo[];
  viewerCanRunSessions?: boolean;
  viewerCanManageRoster?: boolean;
}

export default function AssessmentDetailPage() {
  const { data: session } = useSession();
  const params = useParams();
  const router = useRouter();
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionActionLoading, setSessionActionLoading] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");
  const [generatingFeedback, setGeneratingFeedback] = useState(false);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [feedbackSavedAt, setFeedbackSavedAt] = useState<number | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  const id = params.id as string;
  const role = session?.user?.role;
  const isAssessor = role === "ASSESSOR" || role === "ADMIN";
  const isAdmin = role === "ADMIN";
  const canManageRoster = assessment?.viewerCanManageRoster ?? false;
  const canRunSessions = assessment?.viewerCanRunSessions ?? false;

  useEffect(() => {
    fetchAssessment();
  }, [id]);

  async function fetchAssessment() {
    const res = await fetch(`/api/assessments/${id}`);
    if (res.ok) {
      const data: Assessment = await res.json();
      setAssessment(data);
      setFeedbackText(data.aiFeedback ?? "");
    }
    setLoading(false);
  }

  async function handleSessionAction(
    sessionId: string,
    _action: "complete",
    extra?: { notes?: string }
  ) {
    setSessionActionLoading(true);
    const body: Record<string, unknown> = { sessionId, status: "COMPLETED" };
    if (extra?.notes !== undefined) body.notes = extra.notes;
    const res = await fetch(`/api/assessments/${id}/sessions`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      await fetchAssessment();
    }
    setSessionActionLoading(false);
  }


  async function addAssessor(userId: string) {
    setRosterLoading(true);
    try {
      const res = await fetch(`/api/assessments/${id}/participants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, participantRole: "ASSESSOR" }),
      });
      if (res.ok) {
        await fetchAssessment();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(apiErrorMessage(err, "Failed to add assessor"));
      }
    } finally {
      setRosterLoading(false);
    }
  }

  async function removeAssessor(participantId: string) {
    setRosterLoading(true);
    try {
      const res = await fetch(
        `/api/assessments/${id}/participants?participantId=${encodeURIComponent(participantId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await fetchAssessment();
      } else {
        const err = await res.json().catch(() => ({}));
        alert(apiErrorMessage(err, "Failed to remove assessor"));
      }
    } finally {
      setRosterLoading(false);
    }
  }

  async function createSessions() {
    setSessionActionLoading(true);
    const res = await fetch(`/api/assessments/${id}/sessions`, {
      method: "POST",
    });
    if (res.ok) {
      await fetchAssessment();
    }
    setSessionActionLoading(false);
  }

  async function generateFeedback() {
    setGeneratingFeedback(true);
    try {
      const res = await fetch(`/api/assessments/${id}/feedback`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        setFeedbackText(data.text ?? "");
        setFeedbackSavedAt(null);
      } else {
        const error = await res.json();
        alert(apiErrorMessage(error, "Failed to generate feedback"));
      }
    } catch {
      alert("Failed to generate feedback");
    }
    setGeneratingFeedback(false);
  }

  async function saveFeedback() {
    setSavingFeedback(true);
    try {
      const res = await fetch(`/api/assessments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiFeedback: feedbackText }),
      });
      if (res.ok) {
        setFeedbackSavedAt(Date.now());
        setAssessment((prev) => (prev ? { ...prev, aiFeedback: feedbackText } : prev));
      } else {
        const err = await res.json().catch(() => ({}));
        alert(apiErrorMessage(err, "Failed to save feedback"));
      }
    } catch {
      alert("Failed to save feedback");
    }
    setSavingFeedback(false);
  }

  async function cancelAssessment() {
    setCancelError("");
    if (cancelReason.trim().length === 0) {
      setCancelError("Please provide a reason for cancelling.");
      return;
    }
    setCancelling(true);
    try {
      const res = await fetch(`/api/assessments/${id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: cancelReason }),
      });
      if (res.ok) {
        setCancelOpen(false);
        setCancelReason("");
        await fetchAssessment();
      } else {
        const err = await res.json().catch(() => ({}));
        setCancelError(apiErrorMessage(err, "Failed to cancel assessment"));
      }
    } finally {
      setCancelling(false);
    }
  }

  async function submitForReview() {
    const res = await fetch(`/api/assessments/${id}/submit-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submitForReview" }),
    });
    if (res.ok) {
      await fetchAssessment();
    } else {
      const err = await res.json().catch(() => ({}));
      alert(apiErrorMessage(err, "Failed to end assessment"));
    }
  }

  if (loading)
    return <PageLoader label="Loading assessment…" />;
  if (!assessment)
    return <p className="text-destructive">Assessment not found</p>;

  const isPdpCheck = assessment.assessmentType === "PDP_CHECK";

  const subjects = assessment.participants.filter(
    (p) => p.participantRole === "SUBJECT"
  );
  const assessors = assessment.participants.filter(
    (p) => p.participantRole === "ASSESSOR"
  );

  const participantUserIds = new Set(assessment.participants.map((p) => p.user.id));
  // A subject's own manager can't assess them, so exclude them from the picker.
  const subjectManagerIds = new Set(
    subjects
      .map((p) => p.user.managerId)
      .filter((x): x is string => !!x)
  );
  // Union of ids the AssessorCombobox's own search must not offer.
  const excludedAssessorIds = new Set([...participantUserIds, ...subjectManagerIds]);

  const isSubject = subjects.some((p) => p.user.id === session?.user?.id);
  // Interview prep is private to the people actually interviewing — not admins
  // or managers (the API enforces the same, see requireAssessmentInterviewer).
  const isInterviewer = assessors.some((p) => p.user.id === session?.user?.id);

  const hasSessions = assessment.sessions && assessment.sessions.length > 0;
  const activeSession = hasSessions
    ? assessment.sessions.find((s) => s.status === "IN_PROGRESS")
    : null;
  const canCreateSessions =
    !hasSessions &&
    assessment.status !== "COMPLETED" &&
    assessment.status !== "CANCELLED";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link href="/assessments" className="hover:text-foreground transition-colors">
              Assessments
            </Link>
            <span>/</span>
            <span className="text-foreground/70 truncate">{assessment.title}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{assessment.title}</h1>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={statusVariants[assessment.status]}>
              {statusLabels[assessment.status]}
            </Badge>
            <Badge variant="outline">
              {gradeLabel(assessment.grade)}
            </Badge>
            <Badge variant={isPdpCheck ? "info" : "secondary"}>
              {ASSESSMENT_TYPE_LABELS[assessment.assessmentType] || assessment.assessmentType}
            </Badge>
            {assessment.reviewStatus === "PENDING" && (
              <Badge variant="warning">Pending review</Badge>
            )}
            {assessment.reviewStatus === "REVIEWED" && (
              <Badge variant="success">
                {assessment.gradeUpgraded
                  ? `Upgraded → ${gradeLabel(assessment.newGrade ?? "")}`
                  : "Reviewed"}
              </Badge>
            )}
          </div>
        </div>

        {/* The subject's direct manager drafts their PDP from this assessment. */}
        {assessment.status === "COMPLETED" &&
          subjects[0] &&
          subjects[0].user.managerId === session?.user?.id && (
            <Link
              href={`/users/${subjects[0].user.id}/generate-pdp?assessmentId=${assessment.id}`}
              className={cn(buttonVariants(), "shrink-0")}
            >
              Create PDP
            </Link>
          )}

        {isAdmin &&
          assessment.status !== "CANCELLED" &&
          assessment.status !== "COMPLETED" && (
            <div className="flex gap-2 shrink-0">
              <Button
                variant="destructive"
                onClick={() => {
                  setCancelReason("");
                  setCancelError("");
                  setCancelOpen(true);
                }}
              >
                Cancel assessment
              </Button>
            </div>
          )}
      </div>

      {/* Session Progress */}
      {hasSessions && (
        <AssessmentProgress
          sessions={assessment.sessions}
          canRunSessions={canRunSessions}
          assessmentId={id}
          onSessionAction={handleSessionAction}
          onMeetingChange={fetchAssessment}
          loading={sessionActionLoading}
        />
      )}

      {/* Lazy session creation for old assessments */}
      {canCreateSessions && isAssessor && (
        <Card>
          <CardContent className="py-6 text-center">
            <p className="text-sm text-muted-foreground mb-3">
              No sessions have been created for this assessment yet
            </p>
            <Button onClick={createSessions} disabled={sessionActionLoading}>
              Create sessions
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {/* Info */}
        <Card>
          <CardHeader>
            <CardTitle>Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Created</span>
              <span>{new Date(assessment.createdAt).toLocaleDateString("en-US")}</span>
            </div>
            {assessment.scheduledAt && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Scheduled for</span>
                <span>
                  {new Date(assessment.scheduledAt).toLocaleDateString("en-US")}
                </span>
              </div>
            )}
            {assessment.completedAt && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Completed</span>
                <span>
                  {new Date(assessment.completedAt).toLocaleDateString("en-US")}
                </span>
              </div>
            )}
            {assessment.status === "CANCELLED" && assessment.cancellationReason && (
              <>
                <Separator />
                <div className="rounded-md bg-destructive/10 border border-destructive/30 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-destructive">
                    Cancelled
                    {assessment.cancelledAt
                      ? ` · ${new Date(assessment.cancelledAt).toLocaleDateString("en-US")}`
                      : ""}
                  </p>
                  <p className="text-sm text-foreground whitespace-pre-wrap mt-0.5">
                    {assessment.cancellationReason}
                  </p>
                </div>
              </>
            )}
            {assessment.notes && (
              <>
                <Separator />
                <p className="text-muted-foreground">{assessment.notes}</p>
              </>
            )}
          </CardContent>
        </Card>

        {/* Participants */}
        <Card>
          <CardHeader>
            <CardTitle>Participants</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {subjects.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase mb-2">
                  Subjects
                </p>
                {subjects.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 py-1">
                    {isAssessor ? (
                      <Link
                        href={`/users/${p.user.id}`}
                        className="text-sm hover:text-primary hover:underline underline-offset-2 transition-colors"
                      >
                        {p.user.name}
                      </Link>
                    ) : (
                      <span className="text-sm">{p.user.name}</span>
                    )}
                    {p.user.isArchived && (
                      <Badge variant="outline">Archived</Badge>
                    )}
                    {p.user.jobTitle && (
                      <span className="text-xs text-muted-foreground">
                        {p.user.jobTitle}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {p.user.email}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {(assessors.length > 0 || canManageRoster) && (
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase mb-2">
                  Assessors
                </p>
                {assessors.length === 0 && (
                  <p className="text-sm text-muted-foreground py-1">
                    No assessors assigned yet
                  </p>
                )}
                {assessors.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 py-1">
                    {isAssessor ? (
                      <Link
                        href={`/users/${p.user.id}`}
                        className="text-sm hover:text-primary hover:underline underline-offset-2 transition-colors"
                      >
                        {p.user.name}
                      </Link>
                    ) : (
                      <span className="text-sm">{p.user.name}</span>
                    )}
                    {p.user.isArchived && (
                      <Badge variant="outline">Archived</Badge>
                    )}
                    {p.user.jobTitle && (
                      <span className="text-xs text-muted-foreground">
                        {p.user.jobTitle}
                      </span>
                    )}
                    {p.assignedSections && (
                      <span className="text-xs text-muted-foreground">
                        ({JSON.parse(p.assignedSections).join(", ")})
                      </span>
                    )}
                    {canManageRoster && (
                      <button
                        type="button"
                        onClick={() => removeAssessor(p.id)}
                        disabled={rosterLoading}
                        className="ml-auto text-xs text-destructive hover:underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                {canManageRoster && (
                  <div className="mt-3">
                    <AssessorCombobox
                      role="ASSESSOR,MANAGER"
                      division={subjects[0]?.user.divisionId}
                      excludeIds={excludedAssessorIds}
                      onSelect={(u) => addAssessor(u.id)}
                      disabled={rosterLoading}
                    />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      Only assessors and managers of the subject&apos;s division can be
                      added. The subject&apos;s own manager isn&apos;t shown.
                    </p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Session History */}
      {hasSessions && assessment.sessions.some((s) => s.status === "COMPLETED" || s.status === "IN_PROGRESS") && (
        <Card>
          <CardHeader>
            <CardTitle>Session history</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {assessment.sessions
              .filter((s) => s.status !== "NOT_STARTED")
              .map((s) => {
                // The measured Meet call wins over the Start/Complete clicks:
                // the buttons get pressed a few minutes early or late (or on
                // the way out of the room), the conference record doesn't
                // drift. Falls back to the clicks for sessions that had no
                // Meet call, or while Meet hasn't published the record yet.
                const fromMeet = !!(s.meetStartedAt && s.meetEndedAt);
                const rangeStart = s.meetStartedAt ?? s.startedAt;
                const rangeEnd = s.meetEndedAt ?? s.completedAt;

                const duration =
                  rangeStart && rangeEnd
                    ? `${Math.round(
                        (new Date(rangeEnd).getTime() -
                          new Date(rangeStart).getTime()) /
                          60000
                      )} min`
                    : null;
                // A session closed without a Meet call has no start at all —
                // nothing writes one since the Start button went away — so the
                // date falls back to when it was closed rather than vanishing.
                const dateAnchor = rangeStart ?? rangeEnd;
                const dateStr = dateAnchor
                  ? new Date(dateAnchor).toLocaleDateString("en-US", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                    })
                  : null;
                const hhmm = (iso: string) =>
                  new Date(iso).toLocaleTimeString("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                const timeRange =
                  rangeStart && rangeEnd
                    ? `${hhmm(rangeStart)} – ${hhmm(rangeEnd)}`
                    : rangeStart
                      ? `from ${hhmm(rangeStart)}`
                      : rangeEnd
                        ? `closed ${hhmm(rangeEnd)}`
                        : null;

                const metaParts: React.ReactNode[] = [];
                metaParts.push(
                  <span key="assessor" className="inline-flex items-center gap-1">
                    <svg className="w-3.5 h-3.5 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    {s.assessorName || (s.status === "SKIPPED" ? "—" : "Not assigned")}
                  </span>
                );
                if (dateStr) {
                  metaParts.push(
                    <span key="when" className="inline-flex items-center gap-1">
                      <svg className="w-3.5 h-3.5 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      {dateStr}
                      {timeRange && (
                        <span className="text-muted-foreground">· {timeRange}</span>
                      )}
                    </span>
                  );
                }
                if (duration || s.status === "SKIPPED") {
                  metaParts.push(
                    <span
                      key="dur"
                      className="inline-flex items-center gap-1"
                      title={
                        fromMeet
                          ? "Measured from the Google Meet call"
                          : "From the Start/Complete clicks — no Meet call recorded for this session"
                      }
                    >
                      <svg className="w-3.5 h-3.5 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                      {duration ?? (s.status === "SKIPPED" ? "Skipped" : "—")}
                      {fromMeet && (
                        <span className="text-muted-foreground">· Meet</span>
                      )}
                    </span>
                  );
                }

                return (
                  <div
                    key={s.id}
                    className="relative rounded-xl border border-border bg-card overflow-hidden"
                  >
                    <div
                      className={cn(
                        "absolute left-0 top-0 bottom-0 w-1",
                        s.status === "COMPLETED"
                          ? "bg-success"
                          : s.status === "IN_PROGRESS"
                            ? "bg-info"
                            : s.status === "SKIPPED"
                              ? "bg-muted-foreground/30"
                              : "bg-border"
                      )}
                    />
                    <div className="pl-5 pr-4 py-3.5 space-y-2.5">
                      {/* Top row: stage + status + actions */}
                      <div className="flex items-start gap-3">
                        <SessionStatusIcon status={s.status} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p
                              className={cn(
                                "text-sm font-medium",
                                s.status === "SKIPPED" && "text-muted-foreground line-through"
                              )}
                            >
                              {s.title ?? SESSION_TYPE_LABELS[s.type] ?? s.type}
                            </p>
                            <SessionStatusBadge status={s.status} />
                          </div>
                          {s.description && (
                            <p className="mt-0.5 text-xs text-muted-foreground whitespace-pre-wrap break-words">
                              {s.description}
                            </p>
                          )}
                        </div>
                        {s.status === "COMPLETED" && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 justify-end">
                            {s.recordingLink ? (
                              <a
                                href={s.recordingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:bg-primary/5 px-2 py-1 rounded-md"
                              >
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                  <polygon points="23 7 16 12 23 17 23 7" />
                                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                                </svg>
                                Recording
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground px-2 py-1 rounded-md bg-muted/60">
                                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 animate-pulse" />
                                Recording pending
                              </span>
                            )}
                            {isAssessor && (!s.recordingLink || !s.meetEndedAt) && (
                              <RecordingSyncButton
                                assessmentId={id}
                                sessionId={s.id}
                                onSynced={fetchAssessment}
                              />
                            )}
                          </div>
                        )}
                      </div>

                      {/* Meta line */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-foreground/80 pl-12">
                        {metaParts.map((m, i) => (
                          <Fragment key={i}>{m}</Fragment>
                        ))}
                      </div>

                      {/* Feedback notes */}
                      {s.notes && (
                        <div className="pl-12">
                          <details className="group/notes">
                            <summary className="cursor-pointer list-none inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
                              <svg
                                className="w-3.5 h-3.5 transition-transform group-open/notes:rotate-90"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <polyline points="9 18 15 12 9 6" />
                              </svg>
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                              </svg>
                              Session feedback
                            </summary>
                            <div className="mt-2 text-sm text-foreground/90 whitespace-pre-wrap rounded-md bg-muted/40 border border-border/60 p-3 leading-relaxed">
                              {s.notes}
                            </div>
                          </details>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
          </CardContent>
        </Card>
      )}

      {/* Questions are deleted once the assessment is over (lib/interview-prep deleteInterviewPreps). */}
      {isInterviewer && assessment.status !== "CANCELLED" && assessment.status !== "COMPLETED" && (
        <InterviewPrepCard assessmentId={assessment.id} />
      )}

      {/* Tech Matrix with Self-Assessment — hidden for PDP check, collapsed by default */}
      {assessment.status !== "CANCELLED" && !isPdpCheck && (
        <Card>
          <button
            type="button"
            onClick={() => setMatrixOpen((v) => !v)}
            className="w-full flex items-center gap-2 px-6 py-4 hover:bg-muted/40 rounded-lg transition-colors"
          >
            <span
              className="text-muted-foreground text-xs transition-transform"
              style={{ transform: matrixOpen ? "rotate(0)" : "rotate(-90deg)" }}
            >
              ▼
            </span>
            <span className="text-base font-semibold">Tech matrix</span>
            <span className="text-xs text-muted-foreground ml-auto">
              {matrixOpen ? "Hide" : "Show"}
            </span>
          </button>
          {matrixOpen && (
            <CardContent className="pt-0">
              <AssessmentMatrix
                assessmentId={assessment.id}
                grade={assessment.grade}
                isSubject={isSubject}
                canAssess={canRunSessions}
              />
            </CardContent>
          )}
        </Card>
      )}

      {/* Feedback — general + PDP review flow. Text can be authored manually or via AI. */}
      {/* Shown to the assigned assessors (or an admin) whatever their global role — a
          MANAGER can be the assessor too; mirrors requireAssessmentAssessor. */}
      {assessment.status === "COMPLETED" && (isAdmin || isInterviewer) && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Assessment feedback</CardTitle>
              {feedbackSavedAt && !savingFeedback && (
                <span className="text-xs text-success inline-flex items-center gap-1">
                  <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Saved
                </span>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <textarea
              value={feedbackText}
              onChange={(e) => {
                setFeedbackText(e.target.value);
                setFeedbackSavedAt(null);
              }}
              rows={10}
              placeholder="Write feedback manually, or generate it with AI and edit."
              className="w-full min-h-[220px] rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={saveFeedback}
                disabled={savingFeedback || feedbackText === (assessment.aiFeedback ?? "")}
              >
                {savingFeedback ? "Saving..." : "Save"}
              </Button>
              <Button
                variant="outline"
                onClick={generateFeedback}
                disabled={generatingFeedback}
              >
                {generatingFeedback ? "Generating..." : "Generate with AI"}
              </Button>
              {feedbackText && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFeedbackText("");
                    setFeedbackSavedAt(null);
                  }}
                >
                  Clear
                </Button>
              )}
              <span className="text-xs text-muted-foreground ml-auto">
                {feedbackText.length} chars
              </span>
            </div>

            <Separator />

            {/* End assessment → submit for admin grade review */}
            {assessment.reviewStatus === "NONE" ? (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  When feedback is final, end the assessment to send it for
                  admin review.
                </p>
                <Button
                  onClick={submitForReview}
                  disabled={(assessment.aiFeedback?.trim().length ?? 0) === 0}
                  title={
                    (assessment.aiFeedback?.trim().length ?? 0) === 0
                      ? "Save feedback before ending the assessment"
                      : undefined
                  }
                >
                  End assessment
                </Button>
              </div>
            ) : assessment.reviewStatus === "PENDING" ? (
              <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-warning animate-pulse" />
                Ended — pending admin review
              </p>
            ) : (
              <p className="text-sm text-success inline-flex items-center gap-2">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                {assessment.gradeUpgraded
                  ? `Reviewed — grade upgraded to ${gradeLabel(assessment.newGrade ?? "")}`
                  : "Reviewed — no grade change"}
              </p>
            )}
          </CardContent>
        </Card>
      )}



      <Button variant="outline" onClick={() => router.push("/assessments")}>
        Back to list
      </Button>

      {/* Admin: cancel assessment with a mandatory reason */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel assessment</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              This cancels the assessment. Please provide a reason — it is
              stored on the assessment.
            </p>
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <textarea
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  setCancelError("");
                }}
                rows={4}
                placeholder="Why is this assessment being cancelled?"
                className="w-full min-h-[100px] rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            {cancelError && (
              <p className="text-sm text-destructive">{cancelError}</p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelOpen(false)}
                disabled={cancelling}
              >
                Keep assessment
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={cancelAssessment}
                disabled={cancelling || cancelReason.trim().length === 0}
              >
                {cancelling ? "Cancelling..." : "Cancel assessment"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * The recording is pulled automatically from the assessor's Drive after the
 * meeting ends. This button is the "Refresh" fallback when Google takes
 * longer than 3 minutes to publish the file and the auto-sync missed it.
 */
function RecordingSyncButton({
  assessmentId,
  sessionId,
  onSynced,
}: {
  assessmentId: string;
  sessionId: string;
  onSynced: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function triggerSync() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/assessments/${assessmentId}/sessions/${sessionId}/sync`,
        { method: "POST" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to sync"));
      }
      const data = await res.json();
      if (!data.recordingFound) {
        setError(
          "Recording not found yet. Google publishes it a few minutes after the meeting ends — try again shortly."
        );
      }
      await onSynced();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={triggerSync}
        className="inline-flex items-center text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50 px-1.5 py-1 rounded-md hover:bg-muted"
        title="Sync recording from Google Drive"
      >
        <svg
          className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="23 4 23 10 17 10" />
          <polyline points="1 20 1 14 7 14" />
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
        </svg>
      </button>
      {error && <p className="text-xs text-destructive max-w-[220px]">{error}</p>}
    </div>
  );
}
