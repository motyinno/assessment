import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { loadTree } from "@/lib/contest/tree-server";
import { TreeEditor } from "@/components/contest/tree-editor";

export const dynamic = "force-dynamic";

export default async function ContestTreePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  return <TreeEditor initial={await loadTree(session.user.id)} />;
}
