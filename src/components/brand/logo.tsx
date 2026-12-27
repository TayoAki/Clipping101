import { cn } from "@/lib/utils";

/** A clapperboard cut down to a tile: the slanted stick on top in the accent, the slate below. */
export function LogoTile({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={cn("size-5 shrink-0 text-foreground", className)}>
      <rect width="20" height="20" rx="5" className="fill-current" />
      <path d="M5 9h10v6H5z" className="fill-background" />
      <path d="M5 5h2.5l2 3H7zM9.5 5H12l2 3h-2.5z" className="fill-primary" />
    </svg>
  );
}
