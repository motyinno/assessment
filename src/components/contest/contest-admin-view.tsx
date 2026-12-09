"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronDown, Star } from "lucide-react";
import { UserAvatar } from "@/components/user-avatar";
import { score, type Participant } from "@/lib/contest/wallet";
import { TreeScene } from "./tree-scene";
import { cn } from "@/lib/utils";

/** Stable but meaningless order for blind judging: sort by a hash of the user id. */
function blindOrder(list: Participant[]) {
  const h = (s: string) => [...s].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
  return [...list].sort((a, b) => h(a.userId) - h(b.userId));
}

export function ContestAdminView({ participants, totalDays }: { participants: Participant[]; totalDays: number }) {
  const [tab, setTab] = useState<"standings" | "trees">("standings");
  const [open, setOpen] = useState<string | null>(null);
  const [blind, setBlind] = useState(false);
  const gallery = useMemo(() => (blind ? blindOrder(participants) : participants), [blind, participants]);
  const decorated = participants.filter((p) => p.ornaments.length > 0).length;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Advent standings</h1>
        <p className="text-sm text-muted-foreground">
          Only you see this. Players see their own stars and tree, never anyone else&apos;s. Ranking: stars earned, a gold star counts as 3.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Players" value={participants.length} />
        <Stat label="Stars earned" value={participants.reduce((s, p) => s + p.earned.star, 0)} />
        <Stat label="Trees decorated" value={decorated} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 shadow-[inset_0_-1px_0_var(--border)]">
        <div className="flex gap-1">
          {(["standings", "trees"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "border-b-2 px-3 pb-2.5 pt-1 text-sm",
                tab === t ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {t === "standings" ? "Standings" : "Trees"}
            </button>
          ))}
        </div>
        {tab === "trees" && (
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} className="accent-primary" />
            Hide names (blind judging)
          </label>
        )}
      </div>

      {participants.length === 0 && <p className="text-sm text-muted-foreground">Nobody has played yet.</p>}

      {tab === "standings" && participants.length > 0 && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-12 px-4 py-2.5">#</th>
                <th className="px-4 py-2.5">Player</th>
                <th className="px-4 py-2.5 text-right">Stars</th>
                <th className="px-4 py-2.5 text-right">Gold</th>
                <th className="px-4 py-2.5 text-right">Score</th>
                <th className="px-4 py-2.5 text-right">Days</th>
                <th className="px-4 py-2.5 text-right">Ornaments</th>
                <th className="w-20 px-4 py-2.5">Tree</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {participants.map((p, i) => {
                const isOpen = open === p.userId;
                return (
                  <Fragment key={p.userId}>
                    <tr
                      className="cursor-pointer border-b last:border-b-0 hover:bg-muted/40"
                      onClick={() => setOpen(isOpen ? null : p.userId)}
                    >
                      <td className="px-4 py-2 font-mono text-muted-foreground">{i + 1}</td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-3">
                          <UserAvatar user={{ id: p.userId, name: p.name, photoFileName: p.photoFileName }} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{p.name}</p>
                            <p className="truncate text-xs text-muted-foreground">{p.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right font-mono">{p.earned.star}</td>
                      <td className="px-4 py-2 text-right font-mono">{p.earned.gold}</td>
                      <td className="px-4 py-2 text-right font-mono font-semibold">{score(p)}</td>
                      <td className="px-4 py-2 text-right font-mono">
                        {p.daysPlayed}/{totalDays}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">{p.ornaments.length}</td>
                      <td className="px-4 py-2">
                        <div className="w-12 overflow-hidden rounded">
                          <TreeScene ornaments={p.ornaments} gifts={p.gifts} className="h-auto w-full" />
                        </div>
                      </td>
                      <td className="pr-3">
                        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b bg-muted/20">
                        <td colSpan={9} className="px-4 py-4">
                          <div className="grid gap-5 md:grid-cols-[260px_minmax(0,1fr)]">
                            <div className="overflow-hidden rounded-lg p-1.5">
                              <TreeScene ornaments={p.ornaments} gifts={p.gifts} className="h-auto w-full" />
                            </div>
                            <div className="space-y-3">
                              <p className="text-sm">
                                Spent <b>{p.spent.star}</b> of {p.earned.star} stars and <b>{p.spent.gold}</b> of {p.earned.gold} gold.
                              </p>
                              <table className="text-sm">
                                <thead className="text-xs text-muted-foreground">
                                  <tr>
                                    <th className="pr-6 text-left font-normal">Day</th>
                                    <th className="pr-6 text-left font-normal">Quiz</th>
                                    <th className="pr-6 text-left font-normal">Build</th>
                                  </tr>
                                </thead>
                                <tbody className="font-mono">
                                  {Array.from({ length: totalDays }, (_, d) => d + 1).map((d) => {
                                    const r = p.days[d];
                                    return (
                                      <tr key={d}>
                                        <td className="pr-6">{d}</td>
                                        <td className="pr-6">{r?.answered ? `${r.stars} ★ · ${r.answered} answered` : "—"}</td>
                                        <td className="pr-6">{r?.gold ? `gold · ${r.runs} runs` : r?.runs ? `${r.runs} runs, not passed` : "—"}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "trees" && participants.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {gallery.map((p, i) => (
            <figure key={p.userId} className="overflow-hidden rounded-xl border bg-card">
              <div className="p-1.5">
                <TreeScene ornaments={p.ornaments} gifts={p.gifts} className="h-auto w-full" />
              </div>
              <figcaption className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                {blind ? (
                  <span className="font-medium">Tree #{i + 1}</span>
                ) : (
                  <span className="min-w-0 truncate font-medium">{p.name}</span>
                )}
                <span className="shrink-0 font-mono text-xs text-muted-foreground">{p.ornaments.length} ornaments</span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-center gap-1.5 font-mono text-2xl">
        {label === "Stars earned" && <Star className="size-5 fill-sky-500 text-sky-500" />}
        {value}
      </p>
    </div>
  );
}
