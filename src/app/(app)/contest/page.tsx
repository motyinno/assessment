import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock, Star } from "lucide-react";
import { auth } from "@/lib/auth";
import { loadCalendar } from "@/lib/contest/server";
import { loadTree } from "@/lib/contest/tree-server";
import { TreeScene } from "@/components/contest/tree-scene";
import { LinkButton } from "@/components/ui/link-button";
import { CONTEST_TITLE } from "@/lib/contest/schedule";
import { STORY } from "@/lib/contest/story";
import { Countdown } from "@/components/contest/countdown";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Europe/Minsk",
  });

export default async function ContestPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const [days, tree] = await Promise.all([
    loadCalendar(session.user.id),
    loadTree(session.user.id),
  ]);
  const next =
    days.find((d) => !d.open && d.hasContent) ?? days.find((d) => !d.open);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-foreground pb-5">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            {CONTEST_TITLE}
          </h1>
          <p>{STORY.intro}</p>
          <p className="text-sm text-muted-foreground">
            Each day has a quiz — a star for every answer you get right on the
            first try — and a build, where you tune the system and replay the
            day&apos;s traffic. Pass every check for a gold star.
          </p>
        </div>
        {next && (
          <div className="text-right">
            <p className="text-xs text-muted-foreground">
              Day {next.day} opens in
            </p>
            <Countdown to={next.opensAt} className="font-mono text-2xl" />
          </div>
        )}
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {days.map((d) => {
            const body = (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm text-muted-foreground">
                    Day {d.day}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {dateLabel(d.opensAt)}
                  </span>
                </div>
                <p
                  className={cn(
                    "mt-3 min-h-12 font-medium leading-snug",
                    !d.open && "text-muted-foreground",
                  )}
                >
                  {d.open ? d.title : d.hasContent ? "Opens soon" : "Coming up"}
                </p>
                {d.open ? (
                  <div className="mt-4 flex items-center gap-3 font-mono text-xs">
                    <span className="inline-flex items-center gap-1">
                      <Star className="size-3.5 fill-sky-500 text-sky-500" />{" "}
                      {d.correct}/{d.questions}
                    </span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1",
                        !d.buildPassed && "text-muted-foreground",
                      )}
                    >
                      <Star
                        className={cn(
                          "size-3.5",
                          d.buildPassed ? "fill-amber-500 text-amber-500" : "",
                        )}
                      />{" "}
                      {d.buildPassed ? "gold" : "build"}
                    </span>
                  </div>
                ) : (
                  <Lock className="mt-4 size-4 text-muted-foreground" />
                )}
              </>
            );
            const cls = "block rounded-xl border bg-card p-4 transition-colors";
            return d.open ? (
              <Link
                key={d.day}
                href={`/contest/day/${d.day}`}
                className={cn(
                  cls,
                  "hover:border-foreground/40 hover:bg-muted/40",
                )}
              >
                {body}
              </Link>
            ) : (
              <div key={d.day} className={cn(cls, "bg-muted/30")}>
                {body}
              </div>
            );
          })}
        </div>

        <aside className="overflow-hidden rounded-xl border bg-card">
          <div className="p-2">
            <TreeScene
              ornaments={tree.ornaments}
              gifts={tree.gifts}
              className="h-auto w-full rounded-md"
            />
          </div>
          <div className="space-y-3 px-4 py-4">
            <div className="flex gap-5 font-mono text-sm">
              <span className="inline-flex items-center gap-1.5">
                <Star className="size-4 fill-sky-500 text-sky-500" />{" "}
                {tree.wallet.balance.star}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Star className="size-4 fill-amber-500 text-amber-500" />{" "}
                {tree.wallet.balance.gold}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Spend your stars on ornaments. At the end of the contest the
              nicest trees win something too.
            </p>
            <LinkButton href="/contest/tree" className="w-full">
              {tree.ornaments.length
                ? "Decorate your tree"
                : "Start decorating"}
            </LinkButton>
          </div>
        </aside>
      </div>
    </div>
  );
}
