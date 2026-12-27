import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { NavButton, SidebarHint } from "./app-shell";
import { CONTENT_ID } from "./nav";

const WIDTH = { "2xl": "max-w-2xl", "3xl": "max-w-3xl", "5xl": "max-w-5xl", "6xl": "max-w-6xl", full: "" } as const;

type PageProps = {
  title: string;
  parent?: { href: string; label: string };
  actions?: ReactNode;
  summary?: ReactNode;
  width?: keyof typeof WIDTH;
  center?: boolean;
  /** The children own the content area's padding and width. */
  bleed?: boolean;
  children: ReactNode;
};

/** Every page names itself once, in the band; the footer carries a one-line summary of what the page shows. */
export function Page({ title, parent, actions, summary, width = "3xl", center = false, bleed = false, children }: PageProps) {
  return (
    <>
      <main id={CONTENT_ID} tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
        <div className="top-0 z-10 flex h-11 shrink-0 items-center gap-2 border-b bg-background px-2 md:px-4 [@media(min-height:32rem)]:sticky">
          <NavButton />
          <div className="flex min-w-0 flex-1 items-center gap-1.5 ps-1 text-sm md:ps-0">
            {parent ? (
              <>
                <Link href={parent.href} className="-my-1 inline-flex min-h-7 shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground">
                  {parent.label}
                </Link>
                <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground/60" />
              </>
            ) : null}
            <h1 className="min-w-0 truncate font-medium">{title}</h1>
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
        {bleed ? (
          <div className="flex w-full min-w-0 flex-1 flex-col overflow-x-clip">{children}</div>
        ) : (
          <div className={cn("min-w-0 flex-1 overflow-x-auto", center && "flex flex-col")}>
            <div className={cn("mx-auto flex w-full min-w-0 flex-col gap-6 px-4 py-8", center && "flex-1 justify-center pb-16 sm:px-8", WIDTH[width])}>{children}</div>
          </div>
        )}
      </main>
      <footer className="bottom-0 z-10 flex h-10 shrink-0 items-center gap-3 border-t bg-background px-4 text-muted-foreground text-xs [@media(min-height:32rem)]:sticky">
        {summary ? <span className="min-w-0 truncate tabular-nums">{summary}</span> : null}
        <span className="ms-auto flex items-center gap-4">
          <SidebarHint />
        </span>
      </footer>
    </>
  );
}

/** A titled block inside a page: a small heading, an optional action on its right, then the content. */
export function Section({ title, hint, action, children }: { title: string; hint?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-7 items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium text-sm">{title}</h2>
          {hint ? <p className="mt-0.5 text-pretty text-muted-foreground text-xs">{hint}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
