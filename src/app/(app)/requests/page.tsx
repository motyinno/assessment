"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useConfirm } from "@/components/confirm-dialog";
import { Trash2 } from "lucide-react";
import { gradeLabel } from "@/lib/grades";
import { MAX_CUSTOM_SESSIONS } from "@/lib/assessment-sessions";
import { isSuperAdmin } from "@/lib/roles";

interface RequestUser {
  id: string;
  name: string;
  email: string;
  grade?: string | null;
  divisionId?: string | null;
}

interface Assessor {
  id: string;
  name: string;
  email: string;
}

interface Assessment {
  id: string;
  title: string;
  status: string;
}

interface AssessmentRequest {
  id: string;
  grade: string;
  notes: string | null;
  status: string;
  adminNotes: string | null;
  createdAt: string;
  user: RequestUser;
  assessors: Array<{
    isPrimary: boolean;
    assessor: Assessor;
  }>;
  assessment: Assessment | null;
}

type AssessmentKind = "GENERAL" | "PDP_CHECK";

interface PresetSession {
  title: string;
  description: string | null;
  durationMin: number;
}

function describePreset(sessions: PresetSession[] | undefined): string {
  if (!sessions) return "Loading preset…";
  const total = sessions.reduce((n, s) => n + s.durationMin, 0);
  const hours = total % 60 === 0 ? `${total / 60} h` : `${total} min`;
  return `${sessions.length} session${sessions.length === 1 ? "" : "s"} · ${hours} total`;
}

export default function RequestsPage() {
  const { data: session, status } = useSession();
  const superAdmin = isSuperAdmin(
    session?.user as { role?: string; isSuperAdmin?: boolean } | undefined
  );
  const router = useRouter();
  const [requests, setRequests] = useState<AssessmentRequest[]>([]);
  const [assessors, setAssessors] = useState<Assessor[]>([]);
  const { confirm, confirmDialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<AssessmentRequest | null>(null);
  const [selectedAssessorIds, setSelectedAssessorIds] = useState<string[]>([]);
  const [adminNotes, setAdminNotes] = useState("");
  const [assessmentType, setAssessmentType] = useState<"GENERAL" | "PDP_CHECK">("GENERAL");
  const [suggestion, setSuggestion] = useState<{
    need: number;
    pickedIds: string[];
    eligibleIds: string[];
    ongoing: Record<string, number>;
    proximity: Record<string, 0 | 1 | 2>;
    departments: Record<string, Array<{ id: string; name: string }>>;
  } | null>(null);
  const [loadingSuggestion, setLoadingSuggestion] = useState(false);
  // Sessions: the division preset for each assessment type, or a custom set
  // the approver builds (starting from the preset).
  const [presets, setPresets] = useState<Partial<Record<AssessmentKind, PresetSession[]>>>({});
  const [sessionMode, setSessionMode] = useState<"preset" | "custom">("preset");
  const [customSessions, setCustomSessions] = useState<PresetSession[]>([]);

  useEffect(() => {
    if (status === "loading") return;
    const role = (session?.user as { role?: string } | undefined)?.role;
    if (role !== "ADMIN") {
      router.push("/dashboard");
      return;
    }
    fetchRequests();
  }, [session, status, router]);

  async function fetchRequests() {
    const res = await fetch("/api/assessment-requests");
    if (res.ok) setRequests(await res.json());
  }

  async function fetchAssessors(divisionId: string | null | undefined) {
    // Assessors and managers of the requester's own division only — an
    // assessment is always staffed from within the division (the server
    // enforces the same rule on approve, see assessorPoolWhere). A requester
    // with no division (reachable by a super-admin only) isn't narrowed.
    // pageSize is set high because the UI renders this as one checklist.
    const params = new URLSearchParams({ role: "ASSESSOR,MANAGER", pageSize: "100" });
    if (divisionId) params.set("division", divisionId);
    const res = await fetch(`/api/users?${params}`);
    if (res.ok) {
      const data = await res.json();
      setAssessors(data.items ?? data);
    }
  }

  function openReview(req: AssessmentRequest) {
    setSelected(req);
    setSelectedAssessorIds([]);
    setAdminNotes("");
    setAssessmentType("GENERAL");
    setSuggestion(null);
    setAssessors([]);
    setPresets({});
    setSessionMode("preset");
    setCustomSessions([]);
    setOpen(true);
    void fetchAssessors(req.user.divisionId);
    void loadSuggestion(req.id, "GENERAL", true);
    void loadPreset(req.id, "GENERAL");
    void loadPreset(req.id, "PDP_CHECK");
  }

  async function loadPreset(requestId: string, type: AssessmentKind) {
    const res = await fetch(
      `/api/assessment-requests/${requestId}/session-preset?assessmentType=${type}`
    );
    if (!res.ok) return;
    const data = (await res.json()) as { sessions: PresetSession[] };
    setPresets((prev) => ({ ...prev, [type]: data.sessions }));
  }

  function startCustom() {
    setSessionMode("custom");
    // Start from the preset so "one more session" is a single click.
    if (customSessions.length === 0) {
      setCustomSessions((presets[assessmentType] ?? []).map((s) => ({ ...s })));
    }
  }

  function setCustomCount(count: number) {
    const n = Math.max(1, Math.min(MAX_CUSTOM_SESSIONS, count));
    setCustomSessions((prev) => {
      if (n <= prev.length) return prev.slice(0, n);
      const preset = presets[assessmentType] ?? [];
      const next = [...prev];
      for (let i = prev.length; i < n; i++) {
        next.push(
          preset[i]
            ? { ...preset[i] }
            : { title: `Session ${i + 1}`, description: null, durationMin: 60 }
        );
      }
      return next;
    });
  }

  function updateCustom(idx: number, patch: Partial<PresetSession>) {
    setCustomSessions((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  const customValid =
    customSessions.length > 0 &&
    customSessions.every(
      (s) =>
        s.title.trim() &&
        Number.isInteger(s.durationMin) &&
        s.durationMin >= 1 &&
        s.durationMin <= 480
    );

  async function loadSuggestion(
    requestId: string,
    type: "GENERAL" | "PDP_CHECK",
    applyPicked: boolean
  ) {
    setLoadingSuggestion(true);
    try {
      const res = await fetch(
        `/api/assessment-requests/${requestId}/suggest-assessors?assessmentType=${type}`
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        need: number;
        pickedIds: string[];
        candidates: Array<{
          id: string;
          ongoingCount: number;
          proximity: 0 | 1 | 2;
          departments: Array<{ id: string; name: string }>;
        }>;
      };
      const ongoing: Record<string, number> = {};
      const proximity: Record<string, 0 | 1 | 2> = {};
      const departments: Record<string, Array<{ id: string; name: string }>> = {};
      const eligibleIds: string[] = [];
      for (const c of data.candidates) {
        ongoing[c.id] = c.ongoingCount;
        proximity[c.id] = c.proximity;
        departments[c.id] = c.departments;
        eligibleIds.push(c.id);
      }
      setSuggestion({
        need: data.need,
        pickedIds: data.pickedIds,
        eligibleIds,
        ongoing,
        proximity,
        departments,
      });
      if (applyPicked) setSelectedAssessorIds(data.pickedIds);
    } finally {
      setLoadingSuggestion(false);
    }
  }

  function onAssessmentTypeChange(type: "GENERAL" | "PDP_CHECK") {
    setAssessmentType(type);
    // A custom set was built from the other type's preset — start over.
    setSessionMode("preset");
    setCustomSessions([]);
    if (selected) void loadSuggestion(selected.id, type, true);
  }

  function applyAutoSelection() {
    if (suggestion) setSelectedAssessorIds(suggestion.pickedIds);
  }

  function toggleAssessor(id: string) {
    setSelectedAssessorIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleDecision(newStatus: "APPROVED" | "REJECTED") {
    if (!selected) return;

    const trimmedNotes = adminNotes.trim();
    if (newStatus === "REJECTED" && !trimmedNotes) return;

    const payload: Record<string, unknown> = {
      status: newStatus,
      adminNotes: trimmedNotes,
    };
    if (newStatus === "APPROVED") {
      if (selectedAssessorIds.length === 0) return;
      payload.assessorIds = selectedAssessorIds;
      payload.assessmentType = assessmentType;
      if (sessionMode === "custom") {
        if (!customValid) return;
        payload.customSessions = customSessions.map((s) => ({
          title: s.title.trim(),
          description: s.description,
          durationMin: s.durationMin,
        }));
      }
    }

    const res = await fetch(`/api/assessment-requests/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      // Optimistic update: splice the updated row into local state instead
      // of re-fetching the whole list. The PATCH response carries the new
      // shape (with assessors join + assessment relation included).
      const updated = (await res.json()) as AssessmentRequest;
      setRequests((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r))
      );
      setOpen(false);
      setSelected(null);
    }
  }

  async function handleDelete(req: AssessmentRequest) {
    const kind = req.status === "PENDING" ? "pending" : "rejected";
    const ok = await confirm({
      title: "Delete request?",
      description: `This permanently removes ${req.user.name}'s ${kind} request. This action cannot be undone.`,
      confirmLabel: "Delete request",
      destructive: true,
    });
    if (!ok) return;

    const res = await fetch(`/api/assessment-requests/${req.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setRequests((prev) => prev.filter((r) => r.id !== req.id));
    }
  }

  function renderStatusBadge(s: string) {
    switch (s) {
      case "PENDING":
        return <Badge variant="warning">Pending</Badge>;
      case "APPROVED":
        return <Badge variant="success">Approved</Badge>;
      case "REJECTED":
        return <Badge variant="destructive">Rejected</Badge>;
      default:
        return <Badge variant="secondary">{s}</Badge>;
    }
  }

  const pendingCount = requests.filter((r) => r.status === "PENDING").length;

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Assessment requests</h1>
          <p className="page-subtitle mt-1">
            {pendingCount > 0
              ? `${pendingCount} pending requests`
              : "All requests reviewed"}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Grade</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((req) => (
                <TableRow key={req.id}>
                  <TableCell className="font-medium">{req.user.name}</TableCell>
                  <TableCell>{gradeLabel(req.grade)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {new Date(req.createdAt).toLocaleDateString("en-US")}
                  </TableCell>
                  <TableCell>{renderStatusBadge(req.status)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {req.status === "PENDING" && (
                        <Button variant="outline" size="sm" onClick={() => openReview(req)}>
                          Review
                        </Button>
                      )}
                      {(req.status === "REJECTED" ||
                        (req.status === "PENDING" && superAdmin)) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive"
                          title="Delete request"
                          aria-label="Delete request"
                          onClick={() => handleDelete(req)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review request</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="min-w-0 space-y-4">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Employee</p>
                <p className="font-medium">{selected.user.name}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Grade</p>
                <p className="font-medium">{gradeLabel(selected.grade)}</p>
              </div>
              {selected.notes && (
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Employee comment</p>
                  <p className="text-sm whitespace-pre-wrap break-words">{selected.notes}</p>
                </div>
              )}

              <div className="space-y-2">
                <Label>Assessment type</Label>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`flex flex-col gap-1 rounded-md border p-3 cursor-pointer text-sm transition-colors ${
                      assessmentType === "GENERAL"
                        ? "border-primary bg-primary/5"
                        : "border-input hover:bg-muted/60"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="assessmentType"
                        checked={assessmentType === "GENERAL"}
                        onChange={() => onAssessmentTypeChange("GENERAL")}
                      />
                      <span className="font-medium">General assessment</span>
                    </div>
                    <span className="text-xs text-muted-foreground ml-5">
                      {describePreset(presets.GENERAL)}
                    </span>
                  </label>
                  <label
                    className={`flex flex-col gap-1 rounded-md border p-3 cursor-pointer text-sm transition-colors ${
                      assessmentType === "PDP_CHECK"
                        ? "border-primary bg-primary/5"
                        : "border-input hover:bg-muted/60"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="assessmentType"
                        checked={assessmentType === "PDP_CHECK"}
                        onChange={() => onAssessmentTypeChange("PDP_CHECK")}
                      />
                      <span className="font-medium">PDP review</span>
                    </div>
                    <span className="text-xs text-muted-foreground ml-5">
                      {describePreset(presets.PDP_CHECK)}
                    </span>
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Sessions</Label>
                <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={sessionMode === "preset" ? "secondary" : "ghost"}
                    onClick={() => setSessionMode("preset")}
                  >
                    Default preset
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={sessionMode === "custom" ? "secondary" : "ghost"}
                    onClick={startCustom}
                    disabled={!presets[assessmentType]}
                  >
                    Custom
                  </Button>
                </div>

                {sessionMode === "preset" ? (
                  <ol className="rounded-md border divide-y divide-border text-sm">
                    {(presets[assessmentType] ?? []).map((s, i) => (
                      <li key={i} className="flex items-start gap-3 px-3 py-2">
                        <span className="w-4 shrink-0 text-muted-foreground tabular-nums">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{s.title}</p>
                          {s.description && (
                            <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words">
                              {s.description}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground">{s.durationMin} min</span>
                      </li>
                    ))}
                    {!presets[assessmentType] && (
                      <li className="px-3 py-2 text-muted-foreground">Loading…</li>
                    )}
                  </ol>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">Number of sessions</span>
                      <div className="inline-flex items-center rounded-md border">
                        <button
                          type="button"
                          className="px-2.5 py-1 hover:bg-muted disabled:opacity-40"
                          onClick={() => setCustomCount(customSessions.length - 1)}
                          disabled={customSessions.length <= 1}
                          aria-label="One session fewer"
                        >
                          −
                        </button>
                        <span className="w-8 text-center font-medium tabular-nums">
                          {customSessions.length}
                        </span>
                        <button
                          type="button"
                          className="px-2.5 py-1 hover:bg-muted disabled:opacity-40"
                          onClick={() => setCustomCount(customSessions.length + 1)}
                          disabled={customSessions.length >= MAX_CUSTOM_SESSIONS}
                          aria-label="One more session"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <ol className="rounded-md border divide-y divide-border">
                      {customSessions.map((s, i) => (
                        <li key={i} className="flex items-center gap-2 px-3 py-2 text-sm">
                          <span className="w-4 shrink-0 text-muted-foreground tabular-nums">{i + 1}</span>
                          <input
                            className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm"
                            value={s.title}
                            maxLength={100}
                            aria-label={`Session ${i + 1} name`}
                            onChange={(e) => updateCustom(i, { title: e.target.value })}
                          />
                          <input
                            type="number"
                            min={1}
                            max={480}
                            className="w-16 rounded-md border border-input bg-background px-2 py-1 text-right text-sm tabular-nums"
                            value={Number.isFinite(s.durationMin) ? s.durationMin : ""}
                            aria-label={`Session ${i + 1} duration in minutes`}
                            onChange={(e) => updateCustom(i, { durationMin: Number(e.target.value) })}
                          />
                          <span className="text-xs text-muted-foreground">min</span>
                        </li>
                      ))}
                    </ol>
                    <p className="text-xs text-muted-foreground">
                      Only for this assessment — the preset stays as configured in Session templates.
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>
                    Assign assessors
                    {suggestion && (
                      <span className="text-xs font-normal text-muted-foreground ml-1.5">
                        (need {suggestion.need})
                      </span>
                    )}
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!suggestion || loadingSuggestion}
                    onClick={applyAutoSelection}
                  >
                    {loadingSuggestion ? "Picking..." : "Auto-pick"}
                  </Button>
                </div>
                {selectedAssessorIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedAssessorIds.map((id) => {
                      const a = assessors.find((x) => x.id === id);
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pl-2.5 pr-1 text-xs font-medium text-foreground"
                        >
                          {a ? a.name : "Loading…"}
                          <button
                            type="button"
                            onClick={() => toggleAssessor(id)}
                            className="rounded-full px-1 text-muted-foreground hover:bg-primary/15 hover:text-foreground"
                            aria-label={`Remove ${a?.name ?? "assessor"}`}
                          >
                            ×
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
                <div className="rounded-md border divide-y divide-border max-h-72 overflow-y-auto">
                  {(() => {
                    const sorted = [...assessors].sort((a, b) => {
                      const ea = suggestion?.eligibleIds.includes(a.id) ? 0 : 1;
                      const eb = suggestion?.eligibleIds.includes(b.id) ? 0 : 1;
                      if (ea !== eb) return ea - eb;
                      const oa = suggestion?.ongoing[a.id] ?? 0;
                      const ob = suggestion?.ongoing[b.id] ?? 0;
                      if (oa !== ob) return oa - ob;
                      return a.name.localeCompare(b.name);
                    });
                    return sorted.map((a) => {
                      const eligible =
                        !suggestion || suggestion.eligibleIds.includes(a.id);
                      const isPicked = suggestion?.pickedIds.includes(a.id);
                      const ongoing = suggestion?.ongoing[a.id];
                      const proximity = suggestion?.proximity[a.id];
                      const proximityUnit = suggestion?.departments[a.id]?.[0]?.name;
                      const checked = selectedAssessorIds.includes(a.id);
                      // Unit and load go on their own line so they never
                      // squeeze the name and email (they used to truncate
                      // to "Ale…" next to the badges).
                      const meta = [
                        eligible && proximity === 0 && proximityUnit ? `Same unit: ${proximityUnit}` : null,
                        eligible && proximity === 1 && proximityUnit ? `Neighboring unit: ${proximityUnit}` : null,
                        ongoing !== undefined ? `${ongoing} active` : null,
                      ].filter(Boolean);
                      return (
                        <label
                          key={a.id}
                          className={
                            "flex items-start gap-3 px-3 py-2.5 cursor-pointer text-sm transition-colors " +
                            (checked
                              ? "bg-primary/5"
                              : eligible
                                ? "hover:bg-muted/50"
                                : "opacity-60 hover:bg-muted/40")
                          }
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAssessor(a.id)}
                            className="mt-1 shrink-0 rounded border-gray-300"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="font-medium text-foreground">{a.name}</span>
                              {isPicked && (
                                <Badge variant="success" className="whitespace-nowrap">
                                  Recommended
                                </Badge>
                              )}
                              {!eligible && suggestion && (
                                <Badge variant="outline" className="whitespace-nowrap">
                                  Not eligible
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground break-all">{a.email}</p>
                            {meta.length > 0 && (
                              <p className="mt-0.5 text-[11px] text-muted-foreground">{meta.join(" · ")}</p>
                            )}
                          </div>
                        </label>
                      );
                    });
                  })()}
                </div>
                {suggestion && suggestion.eligibleIds.length === 0 && (
                  <p className="text-xs text-destructive">
                    No eligible assessors per the rules (grade ≥ candidate, not the manager).
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Selected: {selectedAssessorIds.length}
                  {suggestion && (
                    <>
                      {" · "}Rules: grade ≥ employee · not the manager · prefer same/neighboring unit · then lower load
                    </>
                  )}
                </p>
              </div>

              <div className="space-y-2">
                <Label>Administrator comment</Label>
                <textarea
                  className="w-full min-h-[80px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Required when rejecting, optional otherwise"
                />
              </div>

              <div className="flex gap-2 justify-end">
                <Button
                  variant="destructive"
                  onClick={() => handleDecision("REJECTED")}
                  disabled={!adminNotes.trim()}
                  title={
                    !adminNotes.trim()
                      ? "Provide a rejection reason in the comment"
                      : undefined
                  }
                >
                  Reject
                </Button>
                <Button
                  onClick={() => handleDecision("APPROVED")}
                  disabled={
                    selectedAssessorIds.length === 0 ||
                    (sessionMode === "custom" && !customValid)
                  }
                >
                  Approve
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}
