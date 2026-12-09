"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { PRESENT_COLORS } from "@/lib/contest/ornaments";
import { GIFT_MESSAGE_MAX } from "@/lib/contest/wallet";
import type { TreeVisit } from "@/lib/contest/social-server";
import { TreeScene } from "./tree-scene";
import { GiftList } from "./gift-list";
import { cn } from "@/lib/utils";

/** A colleague's tree, read-only, with a form to leave (or change) your present. */
export function TreeVisitView({ visit }: { visit: TreeVisit }) {
  const router = useRouter();
  const [message, setMessage] = useState(visit.mine?.message ?? "");
  const [color, setColor] = useState(visit.mine?.color ?? PRESENT_COLORS[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [giftId, setGiftId] = useState<string | null>(visit.mine?.id ?? null);
  const first = visit.owner.name.split(" ")[0];
  const left = GIFT_MESSAGE_MAX - message.trim().length;

  async function send(method: "PUT" | "DELETE") {
    if (method === "PUT" && !message.trim()) {
      setError("Write a few words first");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/contest/gifts/${visit.owner.id}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify({ message, color }) : undefined,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? "Couldn't save your present");
      if (method === "DELETE") setMessage("");
      else setGiftId(body.gift.id);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your present");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link href="/contest/colleagues" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All colleagues
      </Link>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center gap-3 border-b px-5 py-3">
            <UserAvatar user={visit.owner} size="sm" />
            <h1 className="font-semibold">{visit.owner.name}&apos;s tree</h1>
          </div>
          <div className="flex justify-center p-3">
            <TreeScene
              ornaments={visit.ornaments}
              gifts={visit.gifts}
              selectedGiftId={giftId}
              onGiftClick={setGiftId}
              className="h-auto max-h-[88vh] w-full max-w-[720px] rounded-lg"
            />
          </div>
        </section>

        <aside className="space-y-4">
          <section className="space-y-3 rounded-xl border bg-card px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">{visit.mine ? "Your present" : `Leave ${first} a present`}</h2>
              <p className="text-xs text-muted-foreground">
                It goes under the tree, signed with your name. {first} and everyone visiting can read it.
              </p>
            </div>
            <textarea
              className="w-full resize-y rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setError(null);
              }}
              rows={4}
              maxLength={GIFT_MESSAGE_MAX}
              placeholder="Thanks for all the reviews this year — the queue design was brilliant"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="flex gap-1.5" role="radiogroup" aria-label="Wrapping">
                {PRESENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={color === c.id}
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => setColor(c.id)}
                    className={cn("size-6 rounded-full border-2", color === c.id ? "border-foreground" : "border-transparent")}
                    style={{ background: c.hex }}
                  />
                ))}
              </div>
              <span className={cn("font-mono text-xs", left < 20 ? "text-orange-600" : "text-muted-foreground")}>{left}</span>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex gap-2">
              <Button onClick={() => send("PUT")} disabled={busy}>
                {visit.mine ? "Update present" : "Leave present"}
              </Button>
              {visit.mine && (
                <Button variant="outline" onClick={() => send("DELETE")} disabled={busy}>
                  Take it back
                </Button>
              )}
            </div>
          </section>

          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-5 py-3 text-sm font-semibold">Under the tree</h2>
            <GiftList gifts={visit.gifts} selectedId={giftId} onSelect={setGiftId} empty={`Nobody has left ${first} a present yet. Be the first.`} />
          </section>
        </aside>
      </div>
    </div>
  );
}
