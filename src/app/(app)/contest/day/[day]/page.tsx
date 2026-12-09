import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, Lock, Star } from "lucide-react";
import { auth } from "@/lib/auth";
import { dayContent } from "@/lib/contest/days";
import { checkDay, loadCalendar, loadDayState } from "@/lib/contest/server";
import { LinkButton } from "@/components/ui/link-button";
import { STORY } from "@/lib/contest/story";
import { DayHero, StoryMessage } from "@/components/contest/day-hero";
import { TOTAL_DAYS } from "@/lib/contest/schedule";

export const dynamic = "force-dynamic";

export default async function ContestDayPage({ params }: { params: { day: string } }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const day = Number(params.day);
  if (!checkDay(day).ok) notFound();
  const { meta } = dayContent(day)!;
  const [state, calendar] = await Promise.all([loadDayState(session.user.id, day), loadCalendar(session.user.id)]);
  const answered = Object.keys(state.reveals).length;
  const correct = Object.values(state.reveals).filter((r) => r.correct).length;
  const total = state.questions.length;

  return (
    <div className="space-y-5">
      <Link href="/contest" className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted">
        <ChevronLeft className="size-4" /> Calendar
      </Link>

      <DayHero day={day} title={meta.title} story={meta.story} brief={meta.brief} calendar={calendar} />

      <div className="grid gap-5 md:grid-cols-2">
        <section className="flex flex-col rounded-xl border bg-card">
          <header className="flex items-center justify-between border-b px-5 py-3 text-sm">
            <span className="font-semibold">Part 1 · Quiz</span>
            <span className="text-muted-foreground">A star per answer</span>
          </header>
          <div className="flex flex-1 flex-col gap-4 px-5 py-5">
            <p className="text-sm text-muted-foreground">One star per correct answer, first try only. You can&apos;t change an answer once checked.</p>
            {answered > 0 && (
              <p className="inline-flex items-center gap-1.5 font-mono text-sm">
                <Star className="size-4 fill-sky-500 text-sky-500" /> {correct} of {total} right · {answered}/{total} answered
              </p>
            )}
            <div className="mt-auto">
              <LinkButton href={`/contest/day/${day}/quiz`} variant={state.quizDone ? "outline" : "default"}>
                {state.quizDone ? "Review answers" : answered ? "Continue quiz" : "Start quiz"}
              </LinkButton>
            </div>
          </div>
        </section>

        <section className="flex flex-col rounded-xl border bg-card">
          <header className="flex items-center justify-between border-b px-5 py-3 text-sm">
            <span className="font-semibold">Part 2 · Build</span>
            <span className="inline-flex items-center gap-1 text-amber-600">
              <Star className="size-3.5 fill-current" /> Gold star
            </span>
          </header>
          <div className="flex flex-1 flex-col gap-4 px-5 py-5">
            <p className="text-sm text-muted-foreground">Tune the setup and replay the traffic spike. Pass every check for the gold star.</p>
            {state.build.passedAt && (
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 dark:text-amber-400">
                <Star className="size-4 fill-current" /> Passed
              </p>
            )}
            <div className="mt-auto">
              {state.quizDone ? (
                <LinkButton href={`/contest/day/${day}/build`} variant={state.build.passedAt ? "outline" : "default"}>
                  {state.build.passedAt ? "Open the build" : state.build.runs ? "Continue the build" : "Start the build"}
                </LinkButton>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Lock className="size-4" /> Opens after part 1
                </span>
              )}
            </div>
          </div>
        </section>
      </div>

      {day === TOTAL_DAYS && state.build.passedAt && (
        <section className="rounded-xl border bg-card px-6 py-5 lg:px-8">
          <p className="mb-3 text-sm font-semibold">The morning after</p>
          <StoryMessage from="nika" message={STORY.outro} />
        </section>
      )}
    </div>
  );
}
