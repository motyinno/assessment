"use client";

import { useState } from "react";
import Link from "next/link";
import { Gift, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/user-avatar";
import type { Colleague } from "@/lib/contest/social-server";

export function ColleagueList({ division, colleagues }: { division: string | null; colleagues: Colleague[] }) {
  const [q, setQ] = useState("");
  const shown = colleagues.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Colleagues&apos; trees</h1>
        <p className="text-sm text-muted-foreground">
          {division ? (
            <>
              Everyone in {division}. Look at their trees and leave a present with a few kind words — it&apos;s signed with your name.
            </>
          ) : (
            "Your profile has no division yet, so there's nobody to visit."
          )}
        </p>
      </header>

      {colleagues.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a colleague" className="pl-8" />
        </div>
      )}

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((c) => (
          <li key={c.id}>
            <Link
              href={`/contest/colleagues/${c.id}`}
              className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 transition-colors hover:bg-muted/40"
            >
              <UserAvatar user={c} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {c.ornaments ? `${c.ornaments} ${c.ornaments === 1 ? "ornament" : "ornaments"}` : "Tree not decorated yet"}
                  {c.gifts > 0 && ` · ${c.gifts} ${c.gifts === 1 ? "present" : "presents"}`}
                </p>
              </div>
              {c.gaveGift && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <Gift className="size-3" /> Yours is there
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      {colleagues.length > 0 && shown.length === 0 && <p className="text-sm text-muted-foreground">Nobody by that name.</p>}
    </div>
  );
}
