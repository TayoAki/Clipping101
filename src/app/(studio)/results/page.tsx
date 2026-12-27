import { ChartNoAxesColumnIcon } from "lucide-react";
import Link from "next/link";
import { DailyReview } from "@/components/campaign-panels";
import { EmptyPane } from "@/components/empty-pane";
import { Stat, StatsStrip } from "@/components/kit/stats";
import { Page, Section } from "@/components/shell/page";
import { StagePill } from "@/components/stage";
import { read } from "@/server/store";
import { count, money, worth } from "@/server/view";

export const metadata = { title: "Results" };

export default function Results() {
  const db = read();
  const campaigns = new Map(db.campaigns.map((campaign) => [campaign.id, campaign]));
  const out = db.clips.filter((clip) => clip.postedAt);
  const sum = (clips: typeof out) => clips.reduce((total, clip) => total + (worth(clip, campaigns.get(clip.campaignId)) ?? 0), 0);
  const approved = out.filter((clip) => clip.stage === "approved");
  const pending = out.filter((clip) => clip.stage === "posted" || clip.stage === "submitted");
  const views = out.reduce((total, clip) => total + (clip.views ?? 0), 0);
  const insights = [...db.insights].reverse();
  const ranked = [...out].sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
  if (db.campaigns.length === 0)
    return (
      <Page title="Results">
        <EmptyPane icon={ChartNoAxesColumnIcon} title="No results yet" body="Once clips are posted, paste your dashboard numbers here each morning to see what is working." />
      </Page>
    );
  return (
    <Page title="Results" width="5xl" summary={`${out.length} posted · ${approved.length} approved · ${out.filter((clip) => clip.stage === "rejected").length} rejected`}>
      <StatsStrip label="Totals" className="-mx-4 sm:mx-0 sm:overflow-hidden sm:rounded-lg sm:border-x">
        <Stat label="Views recorded" value={count(views)} />
        <Stat label="Approved clips are worth" value={money(sum(approved))} hint="by the brief's rate, cap and minimum" tone="accent" />
        <Stat label="Still in review" value={money(sum(pending))} hint="not earned until approved" />
        <Stat label="Posted" value={out.length} />
      </StatsStrip>
      <p className="-mt-3 text-pretty text-muted-foreground text-xs">These figures are worked out from the views you record and the pay terms in the brief. Your campaign dashboard is the record of what is actually owed, and money still on hold there is not yours yet.</p>

      <Section title="Morning check-in" hint="Paste your views and which clips were approved, rejected or are pending. Views and outcomes are recorded on the clips, and any rejection reason is added to the checklist.">
        <DailyReview campaigns={db.campaigns.map((campaign) => ({ id: campaign.id, name: campaign.name }))} />
      </Section>

      {insights.map((insight) => (
        <Section key={insight.id} title={`${campaigns.get(insight.campaignId)?.name ?? "Campaign"} · ${new Date(insight.at).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}`} hint={insight.budgetNote ?? undefined}>
          <div className="grid gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-3">
            {(
              [
                ["What is working", insight.working],
                ["Do more of", insight.doMore],
                ["Stop", insight.stop],
              ] as const
            ).map(([title, lines]) => (
              <div key={title} className="bg-background p-3">
                <h3 className="text-muted-foreground text-xs">{title}</h3>
                {lines.length > 0 ? (
                  <ul className="mt-1.5 list-disc space-y-1 ps-4 text-pretty text-[13px]">
                    {lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-[13px] text-muted-foreground">Nothing yet</p>
                )}
              </div>
            ))}
          </div>
        </Section>
      ))}

      {ranked.length > 0 ? (
        <Section title="Posted clips" hint="Most views first. Most clips stay small and one now and then carries the rest; that is normal.">
          <ul className="overflow-hidden rounded-lg border">
            {ranked.map((clip) => {
              const value = clip.stage === "rejected" ? null : worth(clip, campaigns.get(clip.campaignId));
              return (
                <li key={clip.id} className="border-b last:border-b-0">
                  <Link href={`/clips/${clip.id}`} className="flex items-center gap-3 px-3 py-2 text-[13px] hover:bg-accent/40">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{clip.hook}</span>
                      <span className="block truncate text-muted-foreground text-xs">
                        Clip {clip.n} · {campaigns.get(clip.campaignId)?.name}
                      </span>
                    </span>
                    <span className="w-24 shrink-0 text-right tabular-nums">{clip.views === null ? <span className="text-muted-foreground">No views yet</span> : count(clip.views)}</span>
                    <span className="w-20 shrink-0 text-right text-muted-foreground tabular-nums">{value === null ? "" : money(value)}</span>
                    <StagePill stage={clip.stage} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}
    </Page>
  );
}
