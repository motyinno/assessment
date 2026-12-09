"use client";

import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LIGHTS_Y, ORNAMENTS, ornamentDef, priceOf, type OrnamentDef } from "@/lib/contest/ornaments";
import type { OwnTree } from "@/lib/contest/tree-server";
import { TreeScene } from "./tree-scene";
import { GiftList } from "./gift-list";
import { cn } from "@/lib/utils";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function TreeEditor({ initial }: { initial: OwnTree }) {
  const [ornaments, setOrnaments] = useState(initial.ornaments);
  const [wallet, setWallet] = useState(initial.wallet);
  const [giftId, setGiftId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const owned = (kind: string) => ornaments.filter((o) => o.kind === kind).length;

  async function buy(def: OrnamentDef) {
    setBusy(def.kind);
    setError(null);
    try {
      const color = def.colors ? colors[def.kind] ?? def.colors[0].id : null;
      const res = await fetch("/api/contest/tree", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: def.kind, color }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Couldn't buy it");
      setOrnaments((o) => [...o, body.ornament]);
      setWallet(body.wallet);
      setSelected(body.ornament.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't buy it");
    } finally {
      setBusy(null);
    }
  }

  function pickGift(id: string) {
    setGiftId(id);
    document.getElementById(`gift-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // Dragging: follow the pointer in scene coordinates, save on release.
  function grab(id: string, e: ReactPointerEvent<SVGGElement>) {
    e.preventDefault();
    setSelected(id);
    const el = svg.current;
    const start = ornaments.find((o) => o.id === id);
    const ctm = el?.getScreenCTM();
    if (!el || !start || !ctm) return;
    const inv = ctm.inverse();
    const toScene = (cx: number, cy: number) => {
      const p = new DOMPoint(cx, cy).matrixTransform(inv);
      return { x: p.x / el.viewBox.baseVal.width, y: p.y / el.viewBox.baseVal.height };
    };
    const p0 = toScene(e.clientX, e.clientY);
    const offset = { x: start.x - p0.x, y: start.y - p0.y };
    const row = ornamentDef(start.kind)?.place === "row";
    let last = { x: start.x, y: start.y };

    const move = (ev: PointerEvent) => {
      const p = toScene(ev.clientX, ev.clientY);
      last = row ? { x: 0.5, y: clamp(p.y + offset.y, LIGHTS_Y.min, LIGHTS_Y.max) } : { x: clamp(p.x + offset.x, 0.02, 0.98), y: clamp(p.y + offset.y, 0.03, 0.97) };
      setOrnaments((os) => os.map((o) => (o.id === id ? { ...o, ...last } : o)));
    };
    const up = async () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (last.x === start.x && last.y === start.y) return;
      const res = await fetch(`/api/contest/tree/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(last),
      }).catch(() => null);
      if (!res?.ok) {
        setOrnaments((os) => os.map((o) => (o.id === id ? start : o)));
        setError("Couldn't save the new spot");
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  const groups: Array<{ title: string; currency: "star" | "gold" }> = [
    { title: "For stars", currency: "star" },
    { title: "For gold stars", currency: "gold" },
  ];

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
            <div>
              <h1 className="font-semibold">Your tree</h1>
              <p className="text-sm text-muted-foreground">Drag ornaments to place them. Colleagues see your tree, never your stars.</p>
            </div>
          </div>
          <div className="flex justify-center p-3">
            <TreeScene
              svgRef={svg}
              ornaments={ornaments}
              gifts={initial.gifts}
              selectedGiftId={giftId}
              onGiftClick={pickGift}
              selectedId={selected}
              onGrab={grab}
              className="h-auto max-h-[88vh] w-full max-w-[720px] rounded-lg"
            />
          </div>
          <div className="border-t">
            <h2 className="flex items-center justify-between px-5 pt-4 pb-1 text-sm font-semibold">
              Presents from colleagues
              <Link href="/contest/colleagues" className="text-xs font-normal text-muted-foreground hover:text-foreground">
                Visit their trees →
              </Link>
            </h2>
            <GiftList
              gifts={initial.gifts}
              selectedId={giftId}
              onSelect={setGiftId}
              empty="Colleagues in your division can leave a present with a note under your tree. You can do the same for them."
            />
          </div>
        </section>

        <aside className="space-y-4">
          <section className="rounded-xl border bg-card px-5 py-4">
            <h2 className="text-sm font-semibold">Your stars</h2>
            <div className="mt-2 flex gap-6">
              <Balance icon="star" value={wallet.balance.star} earned={wallet.earned.star} />
              <Balance icon="gold" value={wallet.balance.gold} earned={wallet.earned.gold} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              A star for every quiz answer right on the first try, a gold star for every passed build. Spending never lowers what you
              earned.
            </p>
          </section>

          {error && <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-2 text-sm text-destructive">{error}</p>}

          {groups.map((g) => (
            <section key={g.currency} className="rounded-xl border bg-card">
              <h2 className="border-b px-5 py-3 text-sm font-semibold">{g.title}</h2>
              <ul className="divide-y">
                {ORNAMENTS.filter((o) => o.currency === g.currency).map((def) => {
                  const have = owned(def.kind);
                  const price = priceOf(def, have);
                  const full = have >= def.max;
                  const short = price - wallet.balance[def.currency];
                  return (
                    <li key={def.kind} className="space-y-2 px-5 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            {def.label} ·{" "}
                            <span className={cn("font-mono", def.currency === "gold" ? "text-amber-600" : "text-sky-600")}>
                              {price === 0 ? "free" : `${price} ${def.currency === "gold" ? "gold" : price === 1 ? "star" : "stars"}`}
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {def.note}
                            {def.max > 1 && ` · ${have} of ${def.max}`}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant={short > 0 || full ? "outline" : "default"}
                          disabled={full || short > 0 || busy !== null}
                          onClick={() => buy(def)}
                          className="shrink-0"
                        >
                          {full ? (def.max === 1 ? "Yours" : "Full") : short > 0 ? `Need ${short} more` : busy === def.kind ? "…" : "Buy"}
                        </Button>
                      </div>
                      {def.colors && !full && (
                        <div className="flex flex-wrap gap-1.5">
                          {def.colors.map((c) => {
                            const on = (colors[def.kind] ?? def.colors![0].id) === c.id;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                title={c.label}
                                aria-label={`${def.label}: ${c.label}`}
                                aria-pressed={on}
                                onClick={() => setColors((s) => ({ ...s, [def.kind]: c.id }))}
                                className={cn("size-6 rounded-full border-2", on ? "border-foreground" : "border-transparent")}
                                style={{ background: c.hex }}
                              />
                            );
                          })}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </aside>
      </div>
    </div>
  );
}

function Balance({ icon, value, earned }: { icon: "star" | "gold"; value: number; earned: number }) {
  return (
    <div>
      <p className="flex items-center gap-1.5 font-mono text-2xl">
        <Star className={cn("size-5", icon === "gold" ? "fill-amber-500 text-amber-500" : "fill-sky-500 text-sky-500")} />
        {value}
      </p>
      <p className="text-xs text-muted-foreground">
        {icon === "gold" ? "gold" : "stars"} · {earned} earned
      </p>
    </div>
  );
}
