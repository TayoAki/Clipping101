import { CircleCheckIcon, CircleHelpIcon, CircleXIcon } from "lucide-react";
import { notFound } from "next/navigation";
import { CopyRow, EditorChat, NextAction } from "@/components/clip-panels";
import { LiveRefresh } from "@/components/live";
import { Page, Section } from "@/components/shell/page";
import { StagePill } from "@/components/stage";
import { read } from "@/server/store";
import { duration, minutesLeft, postingPace } from "@/server/view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const clip = read().clips.find((row) => row.id === id);
  return { title: clip ? `Clip ${clip.n}` : "Clip" };
}

const MARK = {
  pass: <CircleCheckIcon aria-label="Passes" className="mt-0.5 size-4 shrink-0 text-success-foreground" />,
  fail: <CircleXIcon aria-label="Fails" className="mt-0.5 size-4 shrink-0 text-destructive-foreground" />,
  unknown: <CircleHelpIcon aria-label="Check this yourself" className="mt-0.5 size-4 shrink-0 text-warning-foreground" />,
};

export default async function ClipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = read();
  const clip = db.clips.find((row) => row.id === id);
  if (!clip) notFound();
  const campaign = db.campaigns.find((row) => row.id === clip.campaignId);
  const footage = db.footage.find((row) => row.id === clip.footageId);
  const task = db.tasks.findLast((row) => row.status === "running" && (row.href === `/clips/${clip.id}` || row.href === `/campaigns/${clip.campaignId}`));
  const fileUrl = clip.file ? `/api/files/${clip.file}?v=${clip.version}` : null;
  const posted = db.clips.filter((row) => row.campaignId === clip.campaignId && row.postedAt).length;
  const left = minutesLeft(clip, campaign);
  const failed = clip.checks.filter((check) => check.pass === false).length;
  const judged = clip.checks.filter((check) => check.pass !== null);
  const yours = clip.checks.filter((check) => check.pass === null);
  const caption = clip.copy ? [clip.copy.caption, clip.copy.disclosure, clip.copy.hashtags.join(" ")].filter(Boolean).join("\n\n") : "";
  return (
    <Page title={`Clip ${clip.n}`} parent={{ href: `/campaigns/${clip.campaignId}`, label: campaign?.name ?? "Campaign" }} width="5xl" actions={<StagePill stage={clip.stage} />} summary={`${duration(clip.end - clip.start)} · from ${footage?.name ?? "footage"} at ${duration(clip.start)}${clip.edited ? " · edited by hand" : ""}`}>
      <LiveRefresh active={clip.stage === "rendering" || clip.stage === "posted"} every={clip.stage === "rendering" ? 2000 : 30_000} />
      <div className="grid gap-8 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-3">
          <div className="aspect-[9/16] w-full overflow-hidden rounded-lg border bg-black">
            {fileUrl ? (
              <video key={fileUrl} src={fileUrl} controls playsInline preload="metadata" poster={clip.stills[0] ? `/api/files/${clip.stills[0]}?v=${clip.version}` : undefined} className="size-full" />
            ) : (
              <div className="flex size-full items-center justify-center px-6 text-center text-white/60 text-xs">{clip.stage === "rendering" ? "Cutting the clip" : "Not cut yet"}</div>
            )}
          </div>
          {clip.stills.length > 0 ? (
            <div className="grid grid-cols-3 gap-1.5">
              {clip.stills.map((still) => (
                <img key={still} src={`/api/files/${still}?v=${clip.version}`} alt="Still frame from the clip" className="aspect-[9/16] w-full rounded-sm border object-cover" />
              ))}
            </div>
          ) : null}
          {clip.visual ? <p className="text-pretty text-warning-foreground text-xs">Seen in the stills: {clip.visual}</p> : clip.stills.length > 0 && !clip.edited ? <p className="text-muted-foreground text-xs">The stills were checked for captions over a face and a speaker cut off. Still watch it yourself.</p> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-7">
          <div>
            <h2 className="text-balance font-medium text-lg leading-snug tracking-tight">{clip.hook}</h2>
            <p className="mt-1 text-pretty text-muted-foreground text-sm">{clip.reason}</p>
          </div>
          <Section title="Next step">
            <NextAction clip={clip} fileUrl={fileUrl} platforms={campaign?.constraints.platforms ?? []} campaignUrl={campaign?.url ?? null} minutesLeft={left} pace={postingPace(posted)} detail={task?.detail ?? null} />
          </Section>
          <Section title="Editor">
            <EditorChat clipId={clip.id} notes={clip.notes} busy={clip.stage === "rendering"} detail={task?.detail ?? null} />
          </Section>
          {clip.copy ? (
            <Section title="Post copy" hint="Also saved as a text file next to the clip in the workspace.">
              <div className="overflow-hidden rounded-lg border">
                <CopyRow label="Caption" text={caption} />
                <CopyRow label="Title for the submission" text={clip.copy.whopTitle} />
              </div>
            </Section>
          ) : null}
          {judged.length > 0 ? (
            <Section title="Rule check" hint={clip.edited ? "This check ran before your hand edit. Look it over again." : failed > 0 ? `${failed} ${failed === 1 ? "rule fails" : "rules fail"}. Fix before posting.` : "Every rule that can be checked on the clip passes."}>
              <ul className="overflow-hidden rounded-lg border">
                {judged.map((check) => (
                  <li key={check.rule} className="flex gap-2.5 border-b px-3 py-2 last:border-b-0">
                    {check.pass ? MARK.pass : MARK.fail}
                    <span className="min-w-0">
                      <span className="block text-pretty text-[13px]">{check.rule}</span>
                      {check.note ? <span className="block text-pretty text-muted-foreground text-xs">{check.note}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {yours.length > 0 ? (
            <Section title="Yours to do" hint="These rules are about the post and the page, so nothing here can check them for you.">
              <ul className="overflow-hidden rounded-lg border">
                {yours.map((check) => (
                  <li key={check.rule} className="flex gap-2.5 border-b px-3 py-2 last:border-b-0">
                    {MARK.unknown}
                    <span className="min-w-0">
                      <span className="block text-pretty text-[13px]">{check.rule}</span>
                      {check.note ? <span className="block text-pretty text-muted-foreground text-xs">{check.note}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
