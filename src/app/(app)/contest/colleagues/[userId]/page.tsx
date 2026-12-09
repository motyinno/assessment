import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { canVisit, loadVisit } from "@/lib/contest/social-server";
import { TreeVisitView } from "@/components/contest/tree-visit";

export const dynamic = "force-dynamic";

export default async function ColleagueTreePage({ params }: { params: { userId: string } }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (params.userId === session.user.id) redirect("/contest/tree");
  if (!(await canVisit(session.user, params.userId))) notFound();
  const visit = await loadVisit(session.user.id, params.userId);
  if (!visit) notFound();
  return <TreeVisitView visit={visit} />;
}
