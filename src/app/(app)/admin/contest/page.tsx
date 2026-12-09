import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/roles";
import { loadParticipants } from "@/lib/contest/tree-server";
import { contestSchedule } from "@/lib/contest/schedule";
import { ContestAdminView } from "@/components/contest/contest-admin-view";

export const dynamic = "force-dynamic";

export default async function ContestAdminPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isSuperAdmin(session.user)) redirect("/dashboard");
  const participants = await loadParticipants();
  return <ContestAdminView participants={participants} totalDays={contestSchedule().length} />;
}
