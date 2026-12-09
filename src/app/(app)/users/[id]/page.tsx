"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { gradeLabel, GRADE_VALUES } from "@/lib/grades";
import { apiErrorMessage } from "@/lib/api-error";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ASSESSMENT_TYPE_LABELS } from "@/lib/assessment-sessions";
import { ManagerCombobox } from "@/components/manager-combobox";
import { RoleInCompany } from "@/components/role-in-company";
import { UserCertificatesCard } from "@/components/user-certificates-card";
import { Separator } from "@/components/ui/separator";
import {
  FileText,
  ClipboardList,
  Map,
  Paperclip,
  Pencil,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { planProgress, progressPercent } from "@/lib/pdp-progress";
import { UserAvatar } from "@/components/user-avatar";
import type { HrmUserFields, ManagerLinkRef } from "@/lib/types";
import { PageLoader } from "@/components/brand/page-loader";

interface Assessment {
  id: string;
  title: string;
  status: string;
  grade: string;
  assessmentType: string;
  createdAt: string;
  completedAt: string | null;
}

interface Participation {
  id: string;
  participantRole: string;
  assessment: Assessment;
}

interface Pdp {
  id: string;
  fileName: string;
  createdAt: string;
  driveLink: string | null;
  status: string;
  error: string | null;
  reviewNotes: string | null;
  assessment: { id: string; title: string } | null;
  goals: Array<{ items: Array<{ doneAt: string | null }> }>;
}

interface ManagerRef {
  id: string;
  name: string;
  email: string;
}

interface ProfileData extends Omit<HrmUserFields, "departments"> {
  id: string;
  name: string;
  email: string;
  role: string;
  grade: string | null;
  project: string | null;
  managerId: string | null;
  manager: ManagerRef | null;
  /** HRM-owned fields an admin took over; the sync leaves them alone. */
  hrmLockedFields: string[];
  participations: Participation[];
  pdps: Pdp[];
  // Raw Prisma join shape — flattened before rendering (isFilterable:false
  // units, i.e. single-seat positions, dropped per 08 §9).
  departments: Array<{
    department: { id: string; name: string; typeName: string | null; isFilterable: boolean };
  }>;
  managerLinks: ManagerLinkRef[];
  /** Active units this person heads — drives the "Head of X" badge. */
  headedDepartments: Array<{ id: string; name: string; typeName: string | null }>;
}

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

const ROLE_META: Record<string, { label: string; tone: "warning" | "default" | "secondary" | "info"; accent: string }> = {
  ADMIN: { label: "Admin", tone: "warning", accent: "from-warning/30 to-warning/10 text-warning-foreground" },
  MANAGER: { label: "Manager", tone: "info", accent: "from-info/25 to-info/5 text-info" },
  ASSESSOR: { label: "Assessor", tone: "default", accent: "from-primary/25 to-primary/5 text-primary" },
  USER: { label: "User", tone: "secondary", accent: "from-muted to-muted text-muted-foreground" },
};

const ROLE_LABEL: Record<string, string> = {
  USER: "User",
  ASSESSOR: "Assessor",
  MANAGER: "Manager",
  ADMIN: "Admin",
};

function MetaItem({
  label,
  value,
  children,
}: {
  label: string;
  value?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground uppercase tracking-wide text-[10px]">
        {label}
      </p>
      {children ?? <p className="text-foreground truncate mt-0.5">{value || "—"}</p>}
    </div>
  );
}

const HRM_FIELD_LABEL: Record<string, string> = {
  name: "Name",
  grade: "Grade",
  managerId: "Manager",
  role: "Role",
};

// Shown under a field the HRM sync writes. Once someone edits it here the
// sync stops writing it (lib/hrm/locks.ts), so the note says which state the
// field is in rather than "read-only".
function HrmFieldNote({ locked }: { locked: boolean }) {
  return (
    <p className="text-[11px] text-muted-foreground">
      {locked
        ? "Set manually — the HRM sync keeps this value."
        : "From HRM. If you change it, the HRM sync keeps your version."}
    </p>
  );
}

export default function UserProfilePage() {
  const { data: session, status } = useSession();
  const params = useParams();
  const router = useRouter();
  const userId = params.id as string;

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  const [attachOpen, setAttachOpen] = useState(false);
  const [attachLink, setAttachLink] = useState("");
  const [attachName, setAttachName] = useState("");
  const [attachLoading, setAttachLoading] = useState(false);
  const [attachError, setAttachError] = useState("");
  const [pdpsExpanded, setPdpsExpanded] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<{
    name: string;
    role: string;
    grade: string;
    /** Comma-separated; split into `projects` on submit. */
    projects: string;
    managerId: string | null;
  }>({
    name: "",
    role: "USER",
    grade: "",
    projects: "",
    managerId: null,
  });
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState("");
  const [unlocking, setUnlocking] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  // Per-row retry/remove on a FAILED pdp: which row is busy + any row-level error.
  const [pdpActionId, setPdpActionId] = useState<string | null>(null);
  const [pdpError, setPdpError] = useState<{ id: string; msg: string } | null>(null);
  // The FAILED pdp queued for removal, shown in a confirm dialog.
  const [removeTarget, setRemoveTarget] = useState<{ id: string; fileName: string } | null>(null);

  const currentRole = (session?.user as { role?: string } | undefined)?.role;
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
  const isAdmin = currentRole === "ADMIN";
  const isManagerOfThisUser =
    (currentRole === "MANAGER" || currentRole === "ADMIN") &&
    profile?.managerId === currentUserId;
  const canEdit = isAdmin || isManagerOfThisUser;
  // PDPs are composed and approved by the direct manager (any role) or an
  // admin; the API enforces the admin's division scope.
  const isDirectManager = !!currentUserId && profile?.managerId === currentUserId;
  const canComposePdp = (isAdmin || isDirectManager) && currentUserId !== profile?.id;

  useEffect(() => {
    if (status === "loading") return;
    const role = (session?.user as { role?: string } | undefined)?.role;
    if (role !== "ADMIN" && role !== "ASSESSOR" && role !== "MANAGER") {
      router.push("/dashboard");
      return;
    }
    fetchProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, status, userId]);

  // Poll while any PDP is still generating
  useEffect(() => {
    if (!profile) return;
    const hasGenerating = profile.pdps.some((p) => p.status === "GENERATING");
    if (!hasGenerating) return;
    const t = setInterval(fetchProfile, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  async function fetchProfile() {
    const res = await fetch(`/api/users/${userId}`);
    if (res.ok) {
      setProfile(await res.json());
    }
    setLoading(false);
  }

  function openEdit() {
    if (!profile) return;
    setEditForm({
      name: profile.name,
      role: profile.role,
      grade: profile.grade ?? "",
      projects: profile.projects.join(", "),
      managerId: profile.managerId,
    });
    setEditError("");
    setEditOpen(true);
  }

  // Hand one field back to HRM: the API drops it from hrmLockedFields and the
  // next sync (or the person's next sign-in) writes HRM's value again.
  async function returnToHrm(field: string) {
    if (!profile) return;
    setEditError("");
    setUnlocking(field);
    try {
      const res = await fetch(`/api/users/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hrmUnlock: [field] }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to save"));
      }
      await fetchProfile();
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "Error");
    } finally {
      setUnlocking(null);
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setEditError("");
    setEditLoading(true);
    try {
      // `name` is the only field HRM still owns: the API 409s on its mere
      // presence for a synced person, changed or not. Project and manager are
      // editable again — the sync never writes project, and a manual manager
      // is now protected from it (see the API route's field-policy note).
      const body: Record<string, unknown> = {
        grade: editForm.grade || null,
        // `projects`, not the legacy `project` scalar: the array is what the
        // banner, the directory and My Team all render, and it was empty for
        // every one of the 7475 users because nothing writes it — the sync
        // doesn't, and this form used to write the invisible scalar instead.
        projects: editForm.projects
          .split(",")
          .map((p) => p.trim())
          .filter(Boolean),
      };
      body.name = editForm.name;
      if (isAdmin) {
        body.managerId = editForm.managerId;
        body.role = editForm.role;
      }

      const res = await fetch(`/api/users/${profile.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to save"));
      }
      setEditOpen(false);
      await fetchProfile();
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "Error");
    } finally {
      setEditLoading(false);
    }
  }

  async function handleDelete() {
    if (!profile) return;
    const confirmed = window.confirm(
      `Delete user ${profile.name}? This action cannot be undone.`
    );
    if (!confirmed) return;
    setDeleteError("");
    setDeleteLoading(true);
    try {
      const res = await fetch(`/api/users/${profile.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to delete"));
      }
      router.push("/users");
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Error");
      setDeleteLoading(false);
    }
  }

  async function retryPdp(pdpId: string) {
    setPdpError(null);
    setPdpActionId(pdpId);
    try {
      const res = await fetch(`/api/pdps/${pdpId}/retry`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to retry"));
      }
      // Row flips to GENERATING; the existing poll takes over from here.
      await fetchProfile();
    } catch (e) {
      setPdpError({ id: pdpId, msg: e instanceof Error ? e.message : "Error" });
    } finally {
      setPdpActionId(null);
    }
  }

  async function confirmRemovePdp() {
    if (!removeTarget) return;
    const pdpId = removeTarget.id;
    setPdpError(null);
    setPdpActionId(pdpId);
    try {
      const res = await fetch(`/api/pdps/${pdpId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to remove"));
      }
      setRemoveTarget(null);
      await fetchProfile();
    } catch (e) {
      setPdpError({ id: pdpId, msg: e instanceof Error ? e.message : "Error" });
      setRemoveTarget(null);
    } finally {
      setPdpActionId(null);
    }
  }

  function openAttach() {
    setAttachLink("");
    setAttachName("");
    setAttachError("");
    setAttachOpen(true);
  }

  async function submitAttach(e: React.FormEvent) {
    e.preventDefault();
    setAttachError("");
    setAttachLoading(true);
    try {
      const res = await fetch(`/api/users/${userId}/attach-pdp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driveLink: attachLink,
          fileName: attachName || undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(apiErrorMessage(data, "Failed to add"));
      }
      setAttachOpen(false);
      await fetchProfile();
    } catch (e) {
      setAttachError(e instanceof Error ? e.message : "Error");
    } finally {
      setAttachLoading(false);
    }
  }

  if (loading) return <PageLoader label="Loading profile…" />;
  if (!profile) return <p className="text-destructive">User not found</p>;

  const roleMeta = ROLE_META[profile.role] ?? ROLE_META.USER;
  // Single-seat positions (CEO/CTO) don't count as departments (08 §9).
  const departmentRefs = profile.departments
    .filter((d) => d.department.isFilterable)
    .map((d) => d.department);
  const isHrmManaged = profile.hrmEmployeeId !== null;
  const completedAssessments = profile.participations.filter(
    (p) => p.assessment.status === "COMPLETED"
  ).length;
  // participations come back desc by createdAt, so .find gives the most recent.
  const latestCompletedAssessment =
    profile.participations.find(
      (p) =>
        p.assessment.status === "COMPLETED" &&
        p.assessment.assessmentType !== "PDP_CHECK"
    )?.assessment ?? null;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Link href="/users" className="hover:text-foreground transition-colors">
          Users
        </Link>
        <span>/</span>
        <span className="text-foreground/70 truncate">{profile.name}</span>
      </div>

      {/* Identity banner with all meta + actions */}
      <Card>
        <CardContent className="pt-5 pb-5">
          <div className="flex flex-col lg:flex-row lg:items-center gap-5">
            <div className="flex items-start gap-4 flex-1 min-w-0">
              <UserAvatar user={profile} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight truncate">
                    {profile.name}
                  </h1>
                  <Badge variant={roleMeta.tone}>{roleMeta.label}</Badge>
                  {/* Heading a unit is what earns most of these people their
                      ADMIN role — say so, instead of leaving them looking like
                      an ordinary admin. Names the unit when there's one; a
                      person heading several gets a count with the full list on
                      hover, so the badge can't push the name off the row. */}
                  {profile.headedDepartments.length > 0 && (
                    <Badge
                      variant="info"
                      title={profile.headedDepartments.map((d) => d.name).join(", ")}
                    >
                      {profile.headedDepartments.length === 1
                        ? `Head of ${profile.headedDepartments[0].name}`
                        : `Head of ${profile.headedDepartments.length} units`}
                    </Badge>
                  )}
                  {profile.grade && (
                    <Badge variant="outline">{gradeLabel(profile.grade)}</Badge>
                  )}
                  {profile.isArchived && (
                    <Badge variant="outline">Archived</Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mt-0.5 truncate">
                  {profile.email}
                </p>
                {profile.jobTitle && (
                  <p className="text-sm text-muted-foreground mt-0.5 truncate">
                    {profile.jobTitle}
                  </p>
                )}
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-2 text-xs">
                  {/* Division, not the whole membership list: the full org
                      placement lives in the "Role in the company" card below,
                      and this banner is for the handful of things you scan a
                      profile for. */}
                  <MetaItem label="Division">
                    {profile.division ? (
                      <Link
                        href={`/departments/${profile.division.id}`}
                        className="text-foreground hover:text-primary hover:underline truncate block mt-0.5"
                      >
                        {profile.division.name}
                      </Link>
                    ) : (
                      <p className="text-foreground mt-0.5">—</p>
                    )}
                  </MetaItem>
                  <MetaItem label="Projects">
                    {profile.projects.length === 0 ? (
                      <p className="text-foreground mt-0.5">—</p>
                    ) : (
                      <p className="text-foreground mt-0.5" title={profile.projects.join(", ")}>
                        {profile.projects.join(", ")}
                      </p>
                    )}
                  </MetaItem>
                  <MetaItem label="Manager" value={profile.manager?.name ?? null} />
                  <MetaItem
                    label="Assessments"
                    value={`${completedAssessments} / ${profile.participations.length}`}
                  />
                  <MetaItem label="PDPs" value={String(profile.pdps.length)} />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 lg:flex-col lg:items-stretch lg:w-56 lg:shrink-0">
              {!profile.isArchived && canComposePdp && profile.grade ? (
                <Link
                  href={`/users/${profile.id}/generate-pdp`}
                  className={cn(buttonVariants({ size: "sm" }), "justify-start")}
                >
                  <FileText />
                  Create PDP
                </Link>
              ) : !profile.isArchived && canComposePdp ? (
                <p className="px-1 py-1 text-[11px] text-muted-foreground">
                  No grade — PDP creation unavailable
                </p>
              ) : null}
              {!profile.isArchived && isDirectManager && profile.grade && latestCompletedAssessment && (
                <Link
                  href={`/users/${profile.id}/generate-pdp?assessmentId=${latestCompletedAssessment.id}`}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "justify-start")}
                >
                  <ClipboardList />
                  PDP from assessment
                </Link>
              )}
              <Link
                href={`/users/${profile.id}/roadmap`}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "justify-start")}
              >
                <Map />
                View roadmap
              </Link>
              <Button variant="outline" size="sm" className="justify-start" onClick={openAttach}>
                <Paperclip />
                Attach PDP file
              </Button>

              {(canEdit || isAdmin) && (
                <Separator className="my-1 hidden lg:block" />
              )}
              {canEdit && (
                <Button variant="ghost" size="sm" className="justify-start" onClick={openEdit}>
                  <Pencil />
                  Edit
                </Button>
              )}
              {isAdmin && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleDelete}
                    disabled={deleteLoading || profile.id === currentUserId}
                    className="justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
                    title={
                      profile.id === currentUserId
                        ? "Can't delete your own account"
                        : undefined
                    }
                  >
                    <Trash2 />
                    {deleteLoading ? "Deleting..." : "Delete"}
                  </Button>
                  {deleteError && (
                    <p className="px-1 text-xs text-destructive">{deleteError}</p>
                  )}
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Where this person actually sits in the company — the Unit/Division/
          Department/Team/Group/Person split plus the M1..M5 chain, mirroring
          HRM's own profile card. */}
      <RoleInCompany
        position={{
          jobTitle: profile.jobTitle,
          managerialLevel: profile.managerialLevel,
          professionalLevel: profile.professionalLevel,
          isMentor: profile.isMentor,
          isDeliveryCoordinator: profile.isDeliveryCoordinator,
        }}
        units={departmentRefs}
        managerLinks={profile.managerLinks}
      />

      {/* Assessments + PDPs side-by-side on large screens */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle>Assessments</CardTitle>
            <span className="text-xs text-muted-foreground">
              {profile.participations.length}{" "}
              {profile.participations.length === 1 ? "participation" : "participations"}
            </span>
          </CardHeader>
          <CardContent className="p-0">
            {profile.participations.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                    <rect x="8" y="2" width="8" height="4" rx="1" />
                  </svg>
                </div>
                <p className="text-sm font-medium">No assessments</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Title</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {profile.participations.map((p) => (
                    <TableRow
                      key={p.id}
                      className="cursor-pointer"
                      onClick={() => router.push(`/assessments/${p.assessment.id}`)}
                    >
                      <TableCell className="font-medium">
                        <span className="hover:text-primary transition-colors">
                          {p.assessment.title}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={p.assessment.assessmentType === "PDP_CHECK" ? "info" : "secondary"}>
                          {ASSESSMENT_TYPE_LABELS[p.assessment.assessmentType] || p.assessment.assessmentType}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariants[p.assessment.status]}>
                          {statusLabels[p.assessment.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {new Date(p.assessment.createdAt).toLocaleDateString("en-US")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-1">
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle>PDPs</CardTitle>
            <span className="text-xs text-muted-foreground">
              {profile.pdps.length}{" "}
              {profile.pdps.length === 1 ? "plan" : "plans"}
            </span>
          </CardHeader>
          <CardContent className="p-0">
            {profile.pdps.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </div>
                <p className="text-sm font-medium">No development plans</p>
              </div>
            ) : (
              (() => {
                const sortedPdps = [...profile.pdps].sort(
                  (a, b) =>
                    new Date(b.createdAt).getTime() -
                    new Date(a.createdAt).getTime()
                );
                const [latest, ...older] = sortedPdps;
                const visible = pdpsExpanded ? sortedPdps : [latest];
                const latestActiveId = sortedPdps.find(
                  (p) => p.status === "ACTIVE"
                )?.id;
                const activeCount = sortedPdps.filter(
                  (p) => p.status === "ACTIVE"
                ).length;

                return (
                  <>
                    <ul className="divide-y divide-border">
                      {visible.map((pdp) => {
                        const isLatestActive =
                          pdp.id === latestActiveId && activeCount > 1;
                        const isGenerating = pdp.status === "GENERATING";
                        const isFailed = pdp.status === "FAILED";
                        const isDraft = pdp.status === "DRAFT";
                        return (
                          <li
                            key={pdp.id}
                            className="px-5 py-3 flex items-start gap-3"
                          >
                            <div
                              className={
                                "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 " +
                                (isFailed
                                  ? "bg-destructive/10 text-destructive"
                                  : isGenerating
                                    ? "bg-info/15 text-info"
                                    : isDraft
                                      ? "bg-warning/20 text-warning-foreground"
                                      : "bg-primary/10 text-primary")
                              }
                            >
                              {isGenerating ? (
                                <svg
                                  className="w-4 h-4 animate-spin"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                                </svg>
                              ) : isFailed ? (
                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                  <circle cx="12" cy="12" r="10" />
                                  <line x1="12" y1="8" x2="12" y2="12" />
                                  <line x1="12" y1="16" x2="12.01" y2="16" />
                                </svg>
                              ) : (
                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                  <polyline points="14 2 14 8 20 8" />
                                </svg>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start gap-2">
                                <div className="min-w-0 flex-1">
                                  <Link
                                    href={`/pdps/${pdp.id}`}
                                    className="block text-sm font-medium truncate hover:underline"
                                    title={pdp.fileName}
                                  >
                                    {pdp.fileName.replace(/\.docx$/i, "")}
                                  </Link>
                                  <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
                                    {isGenerating ? (
                                      <Badge variant="info" className="shrink-0">
                                        Generating…
                                      </Badge>
                                    ) : isFailed ? (
                                      <Badge variant="destructive" className="shrink-0">
                                        Failed
                                      </Badge>
                                    ) : isDraft ? (
                                      <Badge variant="warning" className="shrink-0">
                                        Draft
                                      </Badge>
                                    ) : pdp.status === "COMPLETED" ? (
                                      <Badge variant="success" className="shrink-0">
                                        Completed
                                      </Badge>
                                    ) : pdp.status === "ACTIVE" && pdp.goals.length > 0 ? (
                                      <Badge variant="secondary" className="shrink-0" title="Items done">
                                        {progressPercent(planProgress(pdp.goals))}% done
                                      </Badge>
                                    ) : (
                                      isLatestActive && (
                                        <Badge variant="success" className="shrink-0">
                                          Current
                                        </Badge>
                                      )
                                    )}
                                    {pdp.assessment ? (
                                      <Link
                                        href={`/assessments/${pdp.assessment.id}`}
                                        className="inline-flex items-center gap-1 text-primary hover:underline truncate"
                                        title={pdp.assessment.title}
                                      >
                                        <svg className="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M7 17L17 7" />
                                          <polyline points="7 7 17 7 17 17" />
                                        </svg>
                                        {new Date(pdp.createdAt).toLocaleDateString("en-US")}
                                      </Link>
                                    ) : (
                                      <span>
                                        {new Date(pdp.createdAt).toLocaleDateString("en-US")}
                                      </span>
                                    )}
                                  </div>
                                  {isFailed && pdp.error && (
                                    <p className="text-[11px] text-destructive mt-1 truncate" title={pdp.error}>
                                      {pdp.error}
                                    </p>
                                  )}
                                  {pdpError?.id === pdp.id && (
                                    <p className="text-[11px] text-destructive mt-1">
                                      {pdpError.msg}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {!isGenerating && !isFailed && pdp.driveLink && (
                                    <a
                                      href={pdp.driveLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="Open in Google Drive"
                                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:bg-primary/5 px-2 py-1 rounded-md"
                                    >
                                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                        <polyline points="15 3 21 3 21 9" />
                                        <line x1="10" y1="14" x2="21" y2="3" />
                                      </svg>
                                      Drive
                                    </a>
                                  )}
                                  {isFailed && canComposePdp && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => retryPdp(pdp.id)}
                                        disabled={pdpActionId === pdp.id}
                                        title="Retry generation with the same topics"
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:bg-primary/5 px-2 py-1 rounded-md disabled:opacity-50"
                                      >
                                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M23 4v6h-6" />
                                          <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                                        </svg>
                                        {pdpActionId === pdp.id ? "Retrying…" : "Retry"}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setRemoveTarget({ id: pdp.id, fileName: pdp.fileName })}
                                        disabled={pdpActionId === pdp.id}
                                        title="Remove this failed PDP from the list"
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive hover:bg-destructive/5 px-2 py-1 rounded-md disabled:opacity-50"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        Remove
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {older.length > 0 && (
                      <div className="border-t px-5 py-2">
                        <button
                          type="button"
                          onClick={() => setPdpsExpanded((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                        >
                          <svg
                            className={`w-3.5 h-3.5 transition-transform ${pdpsExpanded ? "rotate-180" : ""}`}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="6 9 12 15 18 9" />
                          </svg>
                          {pdpsExpanded
                            ? "Hide previous"
                            : `Show previous (${older.length})`}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()
            )}
          </CardContent>
        </Card>
      </div>

      {/* Certificates — visible to anyone viewing this profile */}
      <UserCertificatesCard userId={profile.id} />

      {/* Edit user dialog */}
      {canEdit && (
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                Edit user
                <span className="block text-sm font-normal text-muted-foreground mt-1">
                  {profile.email}
                </span>
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={submitEdit} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Name</Label>
                <Input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                />
                {isHrmManaged && <HrmFieldNote locked={profile.hrmLockedFields.includes("name")} />}
              </div>
              {isAdmin && (
                <div className="space-y-1.5">
                  <Label>Role</Label>
                  <Select
                    value={editForm.role}
                    onValueChange={(v) => v && setEditForm({ ...editForm, role: v })}
                    disabled={profile.id === currentUserId}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(v: unknown) => (typeof v === "string" ? ROLE_LABEL[v] ?? v : "")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USER">User</SelectItem>
                      <SelectItem value="ASSESSOR">Assessor</SelectItem>
                      <SelectItem value="MANAGER">Manager</SelectItem>
                      <SelectItem value="ADMIN">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                  {profile.id === currentUserId && (
                    <p className="text-[11px] text-muted-foreground">
                      Can't change your own role.
                    </p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Grade</Label>
                  <Select
                    value={editForm.grade || "__none__"}
                    onValueChange={(v) =>
                      setEditForm({ ...editForm, grade: !v || v === "__none__" ? "" : v })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Not set">
                        {(v: unknown) =>
                          typeof v === "string" && v && v !== "__none__"
                            ? gradeLabel(v)
                            : "Not set"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Not set</SelectItem>
                      {GRADE_VALUES.map((g) => (
                        <SelectItem key={g} value={g}>
                          {gradeLabel(g)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Projects</Label>
                  <Input
                    value={editForm.projects}
                    onChange={(e) => setEditForm({ ...editForm, projects: e.target.value })}
                    placeholder="Comma-separated"
                  />
                </div>
              </div>
              {isAdmin && (
                <div className="space-y-1.5">
                  <Label>Manager</Label>
                  <ManagerCombobox
                    value={editForm.managerId}
                    onChange={(id) => setEditForm({ ...editForm, managerId: id })}
                    excludeId={profile.id}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {isHrmManaged
                      ? "Start typing a name or email. Your choice is kept — the HRM sync won't overwrite it."
                      : "Start typing a name or email."}
                  </p>
                </div>
              )}
              {isHrmManaged && isAdmin && profile.hrmLockedFields.length > 0 && (
                <div className="rounded-md border border-dashed px-3 py-2 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Set manually, so the HRM sync leaves them as they are:
                  </p>
                  <ul className="space-y-0.5">
                    {profile.hrmLockedFields.map((field) => (
                      <li key={field} className="flex items-center justify-between text-xs">
                        <span>{HRM_FIELD_LABEL[field] ?? field}</span>
                        <button
                          type="button"
                          className="text-primary hover:underline disabled:opacity-50"
                          disabled={unlocking !== null}
                          onClick={() => returnToHrm(field)}
                        >
                          {unlocking === field ? "Returning..." : "Return to HRM value"}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-muted-foreground">
                    HRM&apos;s value comes back on the next sync or the person&apos;s next sign-in.
                  </p>
                </div>
              )}
              {editError && <p className="text-sm text-destructive">{editError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={editLoading}>
                  {editLoading ? "Saving..." : "Save"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* Attach-by-link dialog */}
      <Dialog open={attachOpen} onOpenChange={setAttachOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Attach PDP by link
              <span className="block text-sm font-normal text-muted-foreground mt-1">
                {profile.name}
              </span>
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submitAttach} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Google Drive / Docs link</Label>
              <Input
                type="url"
                required
                placeholder="https://docs.google.com/document/d/..."
                value={attachLink}
                onChange={(e) => setAttachLink(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Name (optional)</Label>
              <Input
                placeholder="e.g. PDP Q2 2026"
                value={attachName}
                onChange={(e) => setAttachName(e.target.value)}
              />
            </div>
            {attachError && (
              <p className="text-sm text-destructive">{attachError}</p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAttachOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={attachLoading || !attachLink.trim()}>
                {attachLoading ? "Saving..." : "Add"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!removeTarget}
        onOpenChange={(open) => {
          if (!open && !pdpActionId) setRemoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove failed PDP?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This removes the failed plan{" "}
              <span className="font-medium text-foreground break-all">
                {removeTarget?.fileName}
              </span>{" "}
              from the list. This can&apos;t be undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRemoveTarget(null)}
                disabled={!!pdpActionId}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={confirmRemovePdp}
                disabled={!!pdpActionId}
              >
                {pdpActionId ? "Removing…" : "Remove"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

