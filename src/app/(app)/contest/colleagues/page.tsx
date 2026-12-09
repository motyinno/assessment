import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { loadColleagues } from "@/lib/contest/social-server";
import { ColleagueList } from "@/components/contest/colleague-list";

export const dynamic = "force-dynamic";

export default async function ContestColleaguesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { division, list } = await loadColleagues(session.user.id);
  return <ColleagueList division={division} colleagues={list} />;
}
