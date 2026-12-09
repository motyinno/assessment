import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { buildView, checkDay, loadDayState, previewBuild } from "@/lib/contest/server";
import { BuildSimulator } from "@/components/contest/build-simulator";

export const dynamic = "force-dynamic";

export default async function ContestBuildPage({ params }: { params: { day: string } }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const day = Number(params.day);
  if (!checkDay(day).ok) notFound();
  const state = await loadDayState(session.user.id, day);
  if (!state.quizDone) redirect(`/contest/day/${day}`);
  const view = buildView(day);
  const defaults = Object.fromEntries(view.knobs.map((k) => [k.id, k.default]));
  // Saved choices from an older version of the day may no longer fit; fall back to the defaults.
  const start = previewBuild(day, { ...defaults, ...(state.build.lastChoices ?? {}) }) ? { ...defaults, ...(state.build.lastChoices ?? {}) } : defaults;
  return <BuildSimulator day={day} build={view} initial={state.build} startChoices={start} startPreview={previewBuild(day, start)!} />;
}
