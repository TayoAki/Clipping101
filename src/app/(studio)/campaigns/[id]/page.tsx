import { ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { AddFootage, Checklist } from "@/components/campaign-panels";
import { Stat, StatsStrip } from "@/components/kit/stats";
import { LiveRefresh } from "@/components/live";
import { Page, Section } from "@/components/shell/page";
import { Known, StagePill } from "@/components/stage";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { deleteCampaign, researchAgain, runFactory, setJoined } from "@/server/actions";
import { read } from "@/server/store";
import type { Footage } from "@/server/types";
import { count, duration, money, postingPace } from "@/server/view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: read().campaigns.find((row) => row.id === id)?.name ?? "Campaign" };
}

const FOOTAGE: Record<Footage["status"], string> = { uploaded: "Waiting", transcribing: "Transcribing", finding: "Picking moments", transcribed: "Done", error: "Failed" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = read();
  const campaign = db.campaigns.find((row) => row.id === id);
  if (!campaign) notFound();
  const footage = db.footage.filter((row) => row.campaignId === id);
  const clips = db.clips.filter((row) => row.campaignId === id).sort((a, b) => a.n - b.n);
  const running = db.tasks.filter((task) => task.status === "running" && task.href === `/campaigns/${id}`);
  const failed = db.tasks.findLast((task) => task.href === `/campaigns/${id}`);
  const waiting = footage.some((row) => row.status === "uploaded" || row.status === "error") || clips.some((clip) => clip.stage === "found");
  const { constraints: c, pay } = campaign;
  const facts: [string, string | null][] = [
    ["Clip length", c.minSeconds !== null || c.maxSeconds !== null ? `${c.minSeconds ?? 0} to ${c.maxSeconds ?? "any"} seconds` : null],
    ["Platforms", c.platforms.join(", ") || null],
    ["Required caption", c.requiredCaption],
    ["Hashtags", c.hashtags.join(" ") || null],
    ["Disclosure", c.disclosure],
    ["Music", c.musicAllowed === null ? null : c.musicAllowed ? "Allowed" : "Not allowed"],
    ["Views must come from", c.countries.join(", ") || null],
    ["Submit within", c.submitWithinMinutes === null ? null : `${c.submitWithinMinutes} minutes of posting`],
    ["Footage", c.officialFootageOnly === null ? null : c.officialFootageOnly ? "Official files only" : "Any source"],
  ];
  return (
    <Page
      title={campaign.name}
      parent={{ href: "/campaigns", label: "Campaigns" }}
      width="5xl"
      actions={
        <>
          {campaign.url ? (
            <Button variant="ghost" size="sm" render={<a href={campaign.url} target="_blank" rel="noreferrer" />}>
              <ExternalLinkIcon />
              Campaign page
            </Button>
          ) : null}
          <ActionButton variant={campaign.joined ? "outline" : "default"} size="sm" action={setJoined.bind(null, id, !campaign.joined)}>
            {campaign.joined ? "Joined" : "Mark as joined"}
          </ActionButton>
        </>
      }
      summary={`Fit ${campaign.score} of 100 · ${campaign.verdict}`}
    >
      <LiveRefresh active={running.length > 0} />
      {running.map((task) => (
        <p key={task.id} className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px]">
          <Spinner className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-medium">{task.label}</span>
          <span className="min-w-0 truncate text-muted-foreground">{task.detail}</span>
        </p>
      ))}
      {running.length === 0 && failed?.status === "failed" ? <p className="text-pretty rounded-lg border border-destructive/32 bg-destructive/4 px-3 py-2 text-[13px] text-destructive-foreground">{failed.label} stopped: {failed.error}</p> : null}

      <StatsStrip label="Pay" className="-mx-4 sm:mx-0 sm:rounded-lg sm:border-x sm:[&>dl]:rounded-lg sm:overflow-hidden">
        <Stat label="Per 1,000 views" value={<Known value={money(pay.ratePer1k)} />} />
        <Stat label="Budget spent" value={<Known value={pay.budgetUsedPct === null ? "Unknown" : `${Math.round(pay.budgetUsedPct)}%`} />} hint={pay.budgetTotal === null ? undefined : `of ${money(pay.budgetTotal, 0)}`} />
        <Stat label="Cap per clip" value={<Known value={money(pay.capPerClip, 0)} />} />
        <Stat label="Minimum views" value={<Known value={count(pay.minViews)} />} hint="before a clip earns" />
      </StatsStrip>

      {campaign.unknowns.length > 0 ? (
        <Section title="Check these yourself" hint="The brief does not say, and nothing here is guessed.">
          <ul className="list-disc space-y-1 ps-5 text-pretty text-[13px] text-muted-foreground">
            {campaign.unknowns.map((unknown) => (
              <li key={unknown}>{unknown}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      <div className="grid gap-8 md:grid-cols-2">
        <Section title="Checklist" hint="Every clip is checked against these before you post.">
          <Checklist campaignId={id} rules={campaign.rules} />
        </Section>
        <Section title="From the brief">
          <dl className="overflow-hidden rounded-lg border text-[13px]">
            {facts.map(([label, value]) => (
              <div key={label} className="flex gap-3 border-b px-3 py-2 last:border-b-0">
                <dt className="w-36 shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 text-pretty">{value ?? <span className="text-muted-foreground">Not stated</span>}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      <Section
        title="Hooks"
        hint={campaign.research ? (campaign.research.note ?? `From the ${campaign.research.samples.length} most-viewed TikTok results for "${campaign.research.query}". Open a few and see for yourself before trusting a pattern.`) : "Research runs with the factory, or start it now."}
        action={
          <ActionButton variant="outline" size="sm" action={researchAgain.bind(null, id)}>
            {campaign.research ? "Research again" : "Research"}
          </ActionButton>
        }
      >
        {campaign.research ? (
          <div className="grid gap-6 md:grid-cols-2">
            <ul className="overflow-hidden rounded-lg border">
              {campaign.hooks.map((hook) => (
                <li key={hook.id} className="border-b px-3 py-2 last:border-b-0">
                  <span className="block font-medium text-[13px]">{hook.text}</span>
                  <span className="block text-pretty text-muted-foreground text-xs">{hook.why}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-4 text-[13px]">
              <div>
                <h3 className="text-muted-foreground text-xs">What the top clips have in common</h3>
                <ul className="mt-1.5 list-disc space-y-1 ps-5 text-pretty">
                  {campaign.research.patterns.map((pattern) => (
                    <li key={pattern}>{pattern}</li>
                  ))}
                </ul>
              </div>
              {campaign.research.samples.length > 0 ? (
                <div>
                  <h3 className="text-muted-foreground text-xs">Most-viewed results</h3>
                  <ul className="mt-1.5 flex flex-col gap-1">
                    {campaign.research.samples.slice(0, 6).map((sample) => (
                      <li key={sample.url} className="flex gap-2">
                        <span className="w-16 shrink-0 text-right text-muted-foreground tabular-nums">{Intl.NumberFormat("en-US", { notation: "compact" }).format(sample.views)}</span>
                        <a href={sample.url} target="_blank" rel="noreferrer" className="min-w-0 truncate underline-offset-4 hover:underline">
                          {sample.desc || `@${sample.author}`}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Section>

      <Section
        title="Footage"
        hint="Use the files from the campaign's own resources folder."
        action={
          waiting && running.length === 0 ? (
            <ActionButton size="sm" action={runFactory.bind(null, id)}>
              Run the factory
            </ActionButton>
          ) : null
        }
      >
        {footage.length > 0 ? (
          <ul className="overflow-hidden rounded-lg border">
            {footage.map((row) => (
              <li key={row.id} className="flex items-center gap-3 border-b px-3 py-2 text-[13px] last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{row.name}</span>
                  {row.error ? <span className="block text-pretty text-destructive-foreground text-xs">{row.error}</span> : null}
                </span>
                <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                  {duration(row.seconds)} · {row.width}×{row.height}
                  {row.official ? "" : " · not official"}
                </span>
                <span className="w-28 shrink-0 text-right text-muted-foreground text-xs">{FOOTAGE[row.status]}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <AddFootage campaignId={id} />
      </Section>

      <Section
        title="Clips"
        hint={clips.length > 0 ? postingPace(clips.filter((clip) => clip.postedAt).length) : "Moments show up here as the factory finds them."}
        action={
          clips.length > 0 ? (
            <Button variant="outline" size="sm" render={<Link href={`/clips?campaign=${id}`} />}>
              Open the board
            </Button>
          ) : null
        }
      >
        {clips.length > 0 ? (
          <ul className="overflow-hidden rounded-lg border">
            {clips.map((clip) => (
              <li key={clip.id} className="border-b last:border-b-0">
                <Link href={`/clips/${clip.id}`} className="flex items-center gap-3 px-3 py-2 text-[13px] hover:bg-accent/40">
                  <span className="w-12 shrink-0 text-muted-foreground tabular-nums">Clip {clip.n}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{clip.hook}</span>
                  <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                    {duration(clip.end - clip.start)}
                    {clip.views !== null ? ` · ${count(clip.views)} views` : ""}
                  </span>
                  <StagePill stage={clip.stage} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      <div className="flex justify-end">
        <ActionButton variant="destructive-outline" size="sm" action={deleteCampaign.bind(null, id)} goTo="/campaigns" confirm={`Delete ${campaign.name}, its footage and its ${clips.length} clips? This cannot be undone.`}>
          Delete campaign
        </ActionButton>
      </div>
    </Page>
  );
}
