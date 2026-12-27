import { ClapperboardIcon } from "lucide-react";
import Link from "next/link";
import { EmptyPane } from "@/components/empty-pane";
import { LiveRefresh } from "@/components/live";
import { Page } from "@/components/shell/page";
import { cn } from "@/lib/utils";
import { read } from "@/server/store";
import { STAGES } from "@/server/types";
import { count, duration, STAGE_META } from "@/server/view";

export const metadata = { title: "Clips" };

export default async function Clips({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign: only } = await searchParams;
  const db = read();
  const campaigns = new Map(db.campaigns.map((campaign) => [campaign.id, campaign]));
  const clips = db.clips.filter((clip) => !only || clip.campaignId === only);
  const scope = only ? campaigns.get(only)?.name : null;
  const chip = (on: boolean) => cn("inline-flex h-6 items-center rounded-md px-2 text-xs", on ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground");
  return (
    <Page title="Clips" bleed summary={`${clips.length} ${clips.length === 1 ? "clip" : "clips"}${scope ? ` in ${scope}` : ""}`}>
      <LiveRefresh active={clips.some((clip) => clip.stage === "rendering") || db.tasks.some((task) => task.status === "running")} />
      {db.clips.length === 0 ? (
        <EmptyPane icon={ClapperboardIcon} title="No clips yet" body="Hand the factory a brief and footage on Home. Each moment it finds becomes a card here." action={<Link href="/" className="inline-flex h-8 items-center rounded-lg border px-3 font-medium text-sm hover:bg-accent/50">Go to Home</Link>} />
      ) : (
        <>
          {db.campaigns.length > 1 ? (
            <nav aria-label="Campaign" className="flex shrink-0 items-center gap-1 overflow-x-auto border-b px-4 py-1.5">
              <Link href="/clips" className={chip(!only)}>
                All campaigns
              </Link>
              {db.campaigns.map((campaign) => (
                <Link key={campaign.id} href={`/clips?campaign=${campaign.id}`} className={chip(only === campaign.id)}>
                  {campaign.name}
                </Link>
              ))}
            </nav>
          ) : null}
          <div className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto sm:snap-none">
            {STAGES.map((stage) => {
              const cards = clips.filter((clip) => clip.stage === stage).sort((a, b) => a.n - b.n);
              const meta = STAGE_META[stage];
              return (
                <section key={stage} aria-label={meta.label} className="flex w-[85%] shrink-0 snap-start flex-col gap-1.5 p-2 sm:w-56">
                  <header className="flex h-8 shrink-0 items-center gap-2 px-2" title={meta.hint}>
                    <span aria-hidden className={cn("size-2 rounded-full", meta.tone)} />
                    <h2 className="font-medium text-sm">{meta.label}</h2>
                    <span className="text-muted-foreground text-xs tabular-nums">{cards.length}</span>
                  </header>
                  {cards.length === 0 ? <p className="px-2 text-faint-foreground text-xs">No clips</p> : null}
                  <ul className="flex flex-col gap-1.5">
                    {cards.map((clip) => (
                      <li key={clip.id}>
                        <Link href={`/clips/${clip.id}`} className="flex gap-2.5 rounded-lg border bg-card p-2 outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring">
                          {clip.stills[1] ? (
                            <img src={`/api/files/${clip.stills[1]}?v=${clip.version}`} alt="" className="h-20 w-[45px] shrink-0 rounded-sm bg-muted object-cover" />
                          ) : (
                            <span className={cn("h-20 w-[45px] shrink-0 rounded-sm bg-muted", stage === "rendering" && "animate-pulse")} />
                          )}
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="line-clamp-3 text-pretty font-medium text-[13px] leading-snug">{clip.hook}</span>
                            <span className="mt-auto truncate text-muted-foreground text-xs tabular-nums">
                              Clip {clip.n} · {duration(clip.end - clip.start)}
                              {clip.views !== null ? ` · ${count(clip.views)} views` : ""}
                            </span>
                            {!only && db.campaigns.length > 1 ? <span className="truncate text-faint-foreground text-xs">{campaigns.get(clip.campaignId)?.name}</span> : null}
                            {clip.error ? <span className="truncate text-destructive-foreground text-xs">Edit failed</span> : null}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </Page>
  );
}
