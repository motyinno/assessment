"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { DesignDoc } from "@/lib/contest/types";
import { FlowDiagram } from "./flow-diagram";
import { cn } from "@/lib/utils";

/** The day's brief, diagram and numbers — kept next to every question. */
export function DesignDocPanel({ doc }: { doc: DesignDoc }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="rounded-xl border bg-card">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 border-b px-5 py-3.5 text-left text-sm font-semibold"
      >
        <ChevronDown className={cn("size-4 transition-transform", !open && "-rotate-90")} />
        Design doc
      </button>
      {open && (
        <div className="space-y-5 px-5 py-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{doc.intro}</p>
          <FlowDiagram nodes={doc.diagram} />
          <ul className="space-y-2 text-sm leading-relaxed">
            {doc.bullets.map((b) => (
              <li key={b} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" />
                {b}
              </li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-dashed pt-4">
            {doc.facts.map((f) => (
              <div key={f.label}>
                <dt className="text-xs text-muted-foreground">{f.label}</dt>
                <dd className="mt-0.5 font-mono text-sm">{f.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
