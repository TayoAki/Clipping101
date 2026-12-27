import { cn } from "@/lib/utils";
import type { Stage } from "@/server/types";
import { STAGE_META } from "@/server/view";

/** The one status mark a clip carries everywhere: a hairline pill with the stage's dot. */
export function StagePill({ stage, className }: { stage: Stage; className?: string }) {
  const meta = STAGE_META[stage];
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px]", className)}>
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", meta.tone, stage === "rendering" && "animate-pulse")} />
      {meta.label}
    </span>
  );
}

/** A value the brief did not state reads "Unknown" in a muted tone instead of a guessed number. */
export function Known({ value }: { value: string }) {
  return value === "Unknown" ? <span className="font-normal text-muted-foreground">Unknown</span> : <>{value}</>;
}
