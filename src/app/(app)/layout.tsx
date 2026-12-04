import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/app-sidebar";
import { SectionTabs } from "@/components/section-tabs";
import { ActivityBeacon } from "@/components/activity-beacon";
import { canViewActivity } from "@/lib/activity-access";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  // Computed server-side: the viewer list is a runtime env var the client
  // can't read.
  const user = { ...session.user, canViewActivity: canViewActivity(session.user) };

  return (
    <div className="flex h-screen bg-muted/30">
      <AppSidebar user={user} />
      <main className="flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1600px] px-6 py-8 lg:px-10 lg:py-10">
          <ActivityBeacon />
          <SectionTabs user={user} />
          {children}
        </div>
      </main>
    </div>
  );
}
