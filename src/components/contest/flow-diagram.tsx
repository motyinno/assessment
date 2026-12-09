import { Fragment } from "react";
import type { DiagramNode } from "@/lib/contest/types";
import { cn } from "@/lib/utils";

/** Boxes left to right with labelled arrows: the pipeline of a design doc or build. */
export function FlowDiagram({ nodes, className, dense }: { nodes: DiagramNode[]; className?: string; dense?: boolean }) {
  return (
    <div className={cn("flex items-stretch overflow-x-auto pb-1", className)}>
      {nodes.map((n, i) => (
        <Fragment key={`${n.title}-${i}`}>
          <div
            className={cn(
              "flex min-w-[96px] shrink-0 flex-col justify-center border border-foreground/70 bg-card text-center",
              dense ? "px-2.5 py-2" : "px-3 py-2.5",
              n.shape === "pill" && "rounded-full px-4",
              n.shape === "db" && "rounded-[50%/14px] border-t-[3px]",
              n.shape === "queue" && "border-dashed",
              (!n.shape || n.shape === "box") && "rounded-sm"
            )}
          >
            <div className="text-[13px] font-medium leading-tight text-foreground">{n.title}</div>
            {n.subtitle && <div className="mt-0.5 font-mono text-[10.5px] leading-tight text-muted-foreground">{n.subtitle}</div>}
          </div>
          {i < nodes.length - 1 && (
            <div className="flex min-w-[52px] shrink grow flex-col items-center justify-center px-1">
              <span className="font-mono text-[10px] text-muted-foreground">{n.edge ?? ""}</span>
              <div className="relative mt-0.5 h-px w-full bg-foreground/60">
                <span className="absolute -right-px -top-[3.5px] border-y-[4px] border-l-[6px] border-y-transparent border-l-foreground/60" />
              </div>
            </div>
          )}
        </Fragment>
      ))}
    </div>
  );
}
