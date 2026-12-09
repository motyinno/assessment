import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { dayContent } from "@/lib/contest/days";
import { checkDay, loadDayState } from "@/lib/contest/server";
import { QuizRunner } from "@/components/contest/quiz-runner";

export const dynamic = "force-dynamic";

export default async function ContestQuizPage({ params }: { params: { day: string } }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const day = Number(params.day);
  if (!checkDay(day).ok) notFound();
  const { meta } = dayContent(day)!;
  const state = await loadDayState(session.user.id, day);
  return <QuizRunner day={day} doc={meta.doc} questions={state.questions} initialReveals={state.reveals} />;
}
