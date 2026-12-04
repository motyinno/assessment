"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useConfirm } from "@/components/confirm-dialog";
import { MeetingGuestSetting } from "@/components/meeting-guest-setting";
import { ASSESSMENT_TYPE_LABELS } from "@/lib/assessment-sessions";

interface SessionTemplate {
  id: string;
  assessmentType: "GENERAL" | "PDP_CHECK";
  gradeBand: "jun" | "mid" | "sen";
  key: string;
  title: string;
  description: string | null;
  order: number;
  durationMin: number;
  enabled: boolean;
}

interface Division {
  id: string;
  name: string;
}

const GRADE_BANDS = ["jun", "mid", "sen"] as const;
const ASSESSMENT_TYPES = ["GENERAL", "PDP_CHECK"] as const;
const BAND_LABELS: Record<string, string> = {
  jun: "Junior",
  mid: "Middle",
  sen: "Senior",
};

type GroupBy = "grade" | "type";

type FormState = {
  assessmentType: "GENERAL" | "PDP_CHECK";
  gradeBand: "jun" | "mid" | "sen";
  title: string;
  description: string;
  durationMin: string;
  enabled: boolean;
};

const EMPTY_FORM: FormState = {
  assessmentType: "GENERAL",
  gradeBand: "jun",
  title: "",
  description: "",
  durationMin: "60",
  enabled: true,
};

export default function SessionTemplatesPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [templates, setTemplates] = useState<SessionTemplate[]>([]);
  const [groupBy, setGroupBy] = useState<GroupBy>("grade");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SessionTemplate | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const { confirm, confirmDialog } = useConfirm();

  const role = (session?.user as { role?: string } | undefined)?.role;
  const isAdmin = role === "ADMIN";
  const isSuperAdmin = !!(session?.user as { isSuperAdmin?: boolean } | undefined)?.isSuperAdmin;

  const [divisions, setDivisions] = useState<Division[]>([]);
  const [ownDivision, setOwnDivision] = useState<Division | null>(null);
  const [divisionId, setDivisionId] = useState<string>("");
  const [divisionsLoaded, setDivisionsLoaded] = useState(false);
  const selectedDivisionName =
    divisions.find((d) => d.id === divisionId)?.name ?? ownDivision?.name ?? null;

  useEffect(() => {
    if (status === "loading") return;
    if (!isAdmin) {
      router.push("/dashboard");
      return;
    }
    fetch("/api/tech-matrix/divisions")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { divisions: Division[]; own: Division | null } | null) => {
        if (!data) return;
        setDivisions(data.divisions);
        setOwnDivision(data.own);
        // Plain admin: only ever their own division. Super-admin: default to
        // the first one alphabetically until they pick another.
        setDivisionId(data.own?.id ?? data.divisions[0]?.id ?? "");
        setDivisionsLoaded(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, isAdmin, router]);

  useEffect(() => {
    if (!divisionId) return;
    fetchTemplates(divisionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [divisionId]);

  async function fetchTemplates(forDivisionId: string) {
    const res = await fetch(`/api/session-templates?departmentId=${forDivisionId}`);
    if (res.ok) setTemplates(await res.json());
  }

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setError("");
    setOpen(true);
  }

  function openEdit(t: SessionTemplate) {
    setEditing(t);
    setForm({
      assessmentType: t.assessmentType,
      gradeBand: t.gradeBand,
      title: t.title,
      description: t.description ?? "",
      durationMin: String(t.durationMin),
      enabled: t.enabled,
    });
    setError("");
    setOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);

    const durationMin = Number(form.durationMin);
    if (!Number.isFinite(durationMin) || durationMin < 1) {
      setError("Duration must be a positive number of minutes");
      setSaving(false);
      return;
    }

    let res: Response;
    if (editing) {
      // Type / grade band are fixed once created; only title, duration &
      // enabled state change.
      res = await fetch(`/api/session-templates/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          durationMin,
          enabled: form.enabled,
        }),
      });
    } else {
      const siblings = templates.filter(
        (t) =>
          t.assessmentType === form.assessmentType &&
          t.gradeBand === form.gradeBand
      );
      const order = siblings.length;
      res = await fetch("/api/session-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assessmentType: form.assessmentType,
          gradeBand: form.gradeBand,
          title: form.title,
          description: form.description,
          durationMin,
          order,
          enabled: form.enabled,
          departmentId: divisionId,
        }),
      });
    }

    setSaving(false);
    if (res.ok) {
      setOpen(false);
      fetchTemplates(divisionId);
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.error?.message || "Failed to save session template");
    }
  }

  async function toggleEnabled(t: SessionTemplate, enabled: boolean) {
    // Optimistic update.
    setTemplates((prev) =>
      prev.map((x) => (x.id === t.id ? { ...x, enabled } : x))
    );
    const res = await fetch(`/api/session-templates/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) fetchTemplates(divisionId); // revert to server truth on failure
  }

  // Inline edits (name, description, duration) save on blur / Enter. The row
  // updates optimistically; a failed save re-syncs from the server.
  async function patchTemplate(
    t: SessionTemplate,
    patch: Partial<Pick<SessionTemplate, "title" | "description" | "durationMin">>
  ): Promise<boolean> {
    setTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
    const res = await fetch(`/api/session-templates/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) fetchTemplates(divisionId);
    return res.ok;
  }

  async function handleDelete(t: SessionTemplate) {
    const ok = await confirm({
      title: `Delete “${t.title}”?`,
      description: `Removes this session from ${ASSESSMENT_TYPE_LABELS[t.assessmentType]} · ${BAND_LABELS[t.gradeBand]}. To keep it but skip it, toggle it off instead.`,
      confirmLabel: "Delete session",
      destructive: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/session-templates/${t.id}`, {
      method: "DELETE",
    });
    if (res.ok) fetchTemplates(divisionId);
    else {
      const data = await res.json().catch(() => null);
      await confirm({
        title: "Can’t delete this session",
        description: data?.error?.message || "Failed to delete the session.",
        confirmLabel: "OK",
      });
    }
  }

  const rowsFor = (
    assessmentType: "GENERAL" | "PDP_CHECK",
    gradeBand: "jun" | "mid" | "sen"
  ) =>
    templates
      .filter(
        (t) => t.assessmentType === assessmentType && t.gradeBand === gradeBand
      )
      .sort((a, b) => a.order - b.order);

  // Two-level grouping. Outer dimension follows `groupBy`; the inner cards are
  // the other dimension. Default outer = grade band.
  const outerGroups = useMemo(() => {
    if (groupBy === "grade") {
      return GRADE_BANDS.map((gradeBand) => ({
        key: gradeBand,
        label: BAND_LABELS[gradeBand],
        subs: ASSESSMENT_TYPES.map((assessmentType) => ({
          assessmentType,
          gradeBand,
          label: ASSESSMENT_TYPE_LABELS[assessmentType],
          rows: rowsFor(assessmentType, gradeBand),
        })),
      }));
    }
    return ASSESSMENT_TYPES.map((assessmentType) => ({
      key: assessmentType,
      label: ASSESSMENT_TYPE_LABELS[assessmentType],
      subs: GRADE_BANDS.map((gradeBand) => ({
        assessmentType,
        gradeBand,
        label: BAND_LABELS[gradeBand],
        rows: rowsFor(assessmentType, gradeBand),
      })),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, groupBy]);

  if (!isAdmin) return null;

  if (divisionsLoaded && !isSuperAdmin && !ownDivision) {
    return (
      <div className="space-y-6">
        <div className="page-header">
          <div>
            <h1 className="page-title">Session templates</h1>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          No division resolved for your account — contact a super-admin to configure
          session templates.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="page-header">
        <div>
          <h1 className="page-title">Session templates</h1>
          <p className="page-subtitle mt-1">
            The default preset of sessions every new assessment gets, per grade
            band. Click a name or description to edit it in place; toggle a
            session off to skip it without deleting it. When approving a request
            you can still pick a custom set instead.
            {/* The division actually on screen — a super-admin opens on their
                own but may switch, and naming `ownDivision` here would then
                caption the wrong one. */}
            {selectedDivisionName && (
              <> Showing <strong>{selectedDivisionName}</strong>.</>
            )}
          </p>
          {isSuperAdmin && divisions.length > 0 && (
            <div className="mt-2">
              <Select value={divisionId} onValueChange={(v) => v && setDivisionId(v)}>
                <SelectTrigger className="w-64">
                  <SelectValue placeholder="Choose a division">
                    {(v: unknown) =>
                      typeof v === "string" ? (divisions.find((d) => d.id === v)?.name ?? "") : ""
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {divisions.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="lg" onClick={openCreate} />}>
            Add session
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editing ? "Edit session" : "New session template"}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Assessment type</Label>
                  <Select
                    value={form.assessmentType}
                    onValueChange={(v) =>
                      v &&
                      setForm({
                        ...form,
                        assessmentType: v as FormState["assessmentType"],
                      })
                    }
                  >
                    <SelectTrigger className="w-full" disabled={!!editing}>
                      {/* base-ui shows the raw value ("GENERAL") unless given a label. */}
                      <SelectValue>{(v: unknown) => ASSESSMENT_TYPE_LABELS[v as string] ?? ""}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {ASSESSMENT_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {ASSESSMENT_TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Grade band</Label>
                  <Select
                    value={form.gradeBand}
                    onValueChange={(v) =>
                      v &&
                      setForm({
                        ...form,
                        gradeBand: v as FormState["gradeBand"],
                      })
                    }
                  >
                    <SelectTrigger className="w-full" disabled={!!editing}>
                      <SelectValue>{(v: unknown) => BAND_LABELS[v as keyof typeof BAND_LABELS] ?? ""}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {GRADE_BANDS.map((b) => (
                        <SelectItem key={b} value={b}>
                          {BAND_LABELS[b]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Session name / type</Label>
                <Input
                  value={form.title}
                  placeholder="e.g. Technical 1, Live Coding, System Design…"
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Description</Label>
                <textarea
                  className="w-full min-h-[72px] rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={form.description}
                  placeholder="What this session covers, e.g. JS core, async, Node internals"
                  maxLength={1000}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Duration (minutes)</Label>
                <Input
                  type="number"
                  min={1}
                  max={480}
                  value={form.durationMin}
                  onChange={(e) =>
                    setForm({ ...form, durationMin: e.target.value })
                  }
                  required
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={form.enabled}
                  onChange={(e) =>
                    setForm({ ...form, enabled: e.target.checked })
                  }
                />
                Enabled (included when generating sessions)
              </label>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="w-full" disabled={saving}>
                {saving ? "Saving…" : editing ? "Save changes" : "Add session"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Division-wide meeting settings — same division the templates below
          belong to, so the picker above drives both. */}
      {divisionId && (
        <MeetingGuestSetting divisionId={divisionId} divisionName={selectedDivisionName} />
      )}

      {/* Grouping toggle */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">Group by</span>
        <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
          <Button
            variant={groupBy === "grade" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setGroupBy("grade")}
          >
            Grade
          </Button>
          <Button
            variant={groupBy === "type" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setGroupBy("type")}
          >
            Assessment type
          </Button>
        </div>
      </div>

      <div className="space-y-8">
        {outerGroups.map((outer) => (
          <div key={outer.key} className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {outer.label}
            </h2>
            <div className="space-y-4">
              {outer.subs.map((sub) => (
                <Card key={`${sub.assessmentType}:${sub.gradeBand}`}>
                  <CardContent className="p-0">
                    <div className="flex items-center gap-2 border-b px-4 py-3">
                      <Badge
                        variant={
                          groupBy === "grade" ? "default" : "outline"
                        }
                      >
                        {sub.label}
                      </Badge>
                      {(() => {
                        const on = sub.rows.filter((r) => r.enabled).length;
                        const off = sub.rows.length - on;
                        return (
                          <span className="ml-1 flex items-center gap-2 text-sm">
                            <span className="font-semibold text-foreground">
                              {on}
                            </span>
                            <span className="text-muted-foreground">
                              session{on === 1 ? "" : "s"} will be created
                            </span>
                            {off > 0 && (
                              <span className="text-xs text-muted-foreground">
                                · {off} off
                              </span>
                            )}
                          </span>
                        );
                      })()}
                    </div>
                    {sub.rows.length === 0 ? (
                      <p className="px-4 py-4 text-sm text-muted-foreground">
                        No sessions yet.
                      </p>
                    ) : (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-12">On</TableHead>
                            <TableHead className="w-8">#</TableHead>
                            <TableHead>Name &amp; description</TableHead>
                            <TableHead className="w-32">Duration</TableHead>
                            <TableHead className="text-right">
                              Actions
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {sub.rows.map((t) => (
                            <TableRow
                              key={t.id}
                              className={t.enabled ? "" : "opacity-55"}
                            >
                              <TableCell>
                                <input
                                  type="checkbox"
                                  className="size-4 accent-primary"
                                  checked={t.enabled}
                                  onChange={(e) =>
                                    toggleEnabled(t, e.target.checked)
                                  }
                                  aria-label={`Enable ${t.title}`}
                                />
                              </TableCell>
                              <TableCell className="text-muted-foreground tabular-nums">
                                {sub.rows.indexOf(t) + 1}
                              </TableCell>
                              <TableCell className="min-w-0 whitespace-normal">
                                <InlineText
                                  value={t.title}
                                  ariaLabel={`Name of ${t.title}`}
                                  className="font-medium"
                                  required
                                  maxLength={100}
                                  onSave={(title) => patchTemplate(t, { title })}
                                />
                                <InlineText
                                  value={t.description ?? ""}
                                  ariaLabel={`Description of ${t.title}`}
                                  placeholder="Add a description…"
                                  className="text-xs text-muted-foreground"
                                  multiline
                                  maxLength={1000}
                                  onSave={(description) =>
                                    patchTemplate(t, { description: description || null })
                                  }
                                />
                              </TableCell>
                              <TableCell className="text-muted-foreground">
                                <span className="inline-flex items-center gap-1">
                                  <InlineText
                                    value={String(t.durationMin)}
                                    ariaLabel={`Duration of ${t.title} in minutes`}
                                    className="w-14 text-right tabular-nums"
                                    numeric
                                    required
                                    onSave={(v) => patchTemplate(t, { durationMin: Number(v) })}
                                  />
                                  min
                                </span>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openEdit(t)}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={sub.rows.length <= 1}
                                    title={
                                      sub.rows.length <= 1
                                        ? "A preset needs at least one session"
                                        : undefined
                                    }
                                    onClick={() => handleDelete(t)}
                                  >
                                    Delete
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ))}
      </div>

      {confirmDialog}
    </div>
  );
}

/**
 * A value that reads as plain text and turns into an input on click. Saves on
 * blur or Enter (Cmd/Ctrl+Enter when multiline), Escape cancels. Empty values
 * are rejected when `required`; numeric fields accept 1–480.
 */
function InlineText({
  value,
  onSave,
  ariaLabel,
  placeholder,
  className = "",
  multiline = false,
  numeric = false,
  required = false,
  maxLength,
}: {
  value: string;
  onSave: (value: string) => Promise<boolean> | void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  numeric?: boolean;
  required?: boolean;
  maxLength?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  function commit() {
    const next = draft.trim();
    setEditing(false);
    if (next === value.trim()) return;
    if (required && !next) return setDraft(value);
    if (numeric) {
      const n = Number(next);
      if (!Number.isInteger(n) || n < 1 || n > 480) return setDraft(value);
    }
    void onSave(next);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setDraft(value);
      setEditing(false);
    } else if (e.key === "Enter" && (!multiline || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      commit();
    }
  }

  const base =
    "block w-full rounded-md px-1.5 py-0.5 -mx-1.5 text-left outline-none";

  if (!editing) {
    return (
      <button
        type="button"
        aria-label={`Edit: ${ariaLabel}`}
        title="Click to edit"
        onClick={() => setEditing(true)}
        className={`${base} cursor-text hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring whitespace-pre-wrap break-words ${className} ${
          value ? "" : "italic text-muted-foreground/70"
        }`}
      >
        {value || placeholder || "—"}
      </button>
    );
  }

  const inputClass = `${base} bg-background ring-2 ring-ring ${className}`;
  return multiline ? (
    <textarea
      autoFocus
      aria-label={ariaLabel}
      rows={2}
      maxLength={maxLength}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      className={`${inputClass} resize-y`}
    />
  ) : (
    <input
      autoFocus
      aria-label={ariaLabel}
      type={numeric ? "number" : "text"}
      min={numeric ? 1 : undefined}
      max={numeric ? 480 : undefined}
      maxLength={maxLength}
      value={draft}
      placeholder={placeholder}
      // Renaming is the common case — start with the old value selected.
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      className={inputClass}
    />
  );
}
