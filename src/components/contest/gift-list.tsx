"use client";

import { Gift } from "lucide-react";
import { UserAvatar } from "@/components/user-avatar";
import { PRESENT_COLORS } from "@/lib/contest/ornaments";
import type { GiftView } from "@/lib/contest/wallet";
import { cn } from "@/lib/utils";

const hexOf = (id: string) => PRESENT_COLORS.find((c) => c.id === id)?.hex ?? PRESENT_COLORS[0].hex;

/** Signed presents under a tree, oldest first. */
export function GiftList({
  gifts,
  selectedId,
  onSelect,
  empty,
}: {
  gifts: GiftView[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  empty?: React.ReactNode;
}) {
  if (!gifts.length) return <div className="px-5 py-4 text-sm text-muted-foreground">{empty ?? "No presents yet."}</div>;
  return (
    <ul className="divide-y">
      {gifts.map((g) => (
        <li
          key={g.id}
          id={`gift-${g.id}`}
          onClick={onSelect ? () => onSelect(g.id) : undefined}
          className={cn("flex gap-3 px-5 py-3", onSelect && "cursor-pointer hover:bg-muted/40", selectedId === g.id && "bg-sky-500/10")}
        >
          <UserAvatar user={g.from} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              {g.from.name}
              <Gift className="size-3.5" style={{ color: hexOf(g.color) }} aria-hidden />
            </p>
            <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{g.message}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
