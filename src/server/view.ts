import { read } from "./store";
import type { Campaign, Clip, Stage } from "./types";

/** What each stage is called on the board, and the colour its dot takes. The tones reuse the board's stage palette. */
export const STAGE_META: Record<Stage, { label: string; tone: string; hint: string }> = {
  found: { label: "Found", tone: "bg-stage-queued", hint: "Moments picked from the transcript, not cut yet" },
  rendering: { label: "Editing", tone: "bg-stage-implementing", hint: "Being cut, captioned and checked" },
  review: { label: "To review", tone: "bg-stage-waiting", hint: "Watch it, then approve or send a note" },
  ready: { label: "Ready to post", tone: "bg-stage-verifying", hint: "Approved; post it yourself and paste the link" },
  posted: { label: "Posted", tone: "bg-stage-pr", hint: "Live; the link still has to be submitted" },
  submitted: { label: "Submitted", tone: "bg-stage-investigating", hint: "Waiting for the campaign's review" },
  approved: { label: "Approved", tone: "bg-stage-merged", hint: "Counting views toward the payout" },
  rejected: { label: "Rejected", tone: "bg-stage-failed", hint: "The reason becomes a rule on the checklist" },
};

export const money = (value: number | null, digits = 2) => (value === null ? "Unknown" : `$${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`);
export const count = (value: number | null) => (value === null ? "Unknown" : value.toLocaleString("en-US"));
export const duration = (seconds: number) => {
  const total = Math.round(seconds);
  return total >= 3600 ? `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m` : total >= 60 ? `${Math.floor(total / 60)}m ${total % 60}s` : `${total}s`;
};

/** What a clip's recorded views are worth under the campaign's pay rules, or null when the rate or the views are unknown. */
export function worth(clip: Clip, campaign: Campaign | undefined): number | null {
  const rate = campaign?.pay.ratePer1k ?? null;
  if (clip.views === null || rate === null) return null;
  if (campaign?.pay.minViews && clip.views < campaign.pay.minViews) return 0;
  const earned = (clip.views / 1000) * rate;
  return campaign?.pay.capPerClip ? Math.min(earned, campaign.pay.capPerClip) : earned;
}

/** Minutes left to submit a posted clip, when the campaign sets a window. Negative once it has passed. */
export function minutesLeft(clip: Clip, campaign: Campaign | undefined, at = Date.now()): number | null {
  const window = campaign?.constraints.submitWithinMinutes ?? null;
  if (clip.stage !== "posted" || !clip.postedAt || window === null) return null;
  return Math.round(window - (at - new Date(clip.postedAt).getTime()) / 60_000);
}

export interface Need {
  key: string;
  kind: "review" | "post" | "submit" | "failed";
  title: string;
  body: string;
  href: string;
  action: string;
}

/** Everything waiting on the person, most pressing first: a submit window that is running, then failures, reviews and posts. */
export function needsYou(): Need[] {
  const db = read();
  const campaigns = new Map(db.campaigns.map((campaign) => [campaign.id, campaign]));
  const needs: Need[] = [];
  for (const clip of db.clips) {
    const campaign = campaigns.get(clip.campaignId);
    const title = `Clip ${clip.n} · ${campaign?.name ?? "campaign"}`;
    const href = `/clips/${clip.id}`;
    if (clip.stage === "posted") {
      const left = minutesLeft(clip, campaign);
      const body = left === null ? "It is live. Submit the link on the campaign page." : left > 0 ? `It is live. Submit the link within ${left} min.` : `The ${campaign?.constraints.submitWithinMinutes}-minute submit window has passed. Submit now and check the campaign still accepts it.`;
      needs.push({ key: clip.id, kind: "submit", title, body, href, action: "Submit" });
    } else if (clip.error && clip.stage !== "rendering") needs.push({ key: clip.id, kind: "failed", title, body: `The edit failed: ${clip.error}`, href, action: "Open" });
    else if (clip.stage === "review") {
      const body = clip.visual ? `Check the stills: ${clip.visual}` : clip.checks.some((check) => check.pass === false) ? "A rule check failed. Watch it and send the editor a note." : `"${clip.hook}". Watch it, then approve or send a note.`;
      needs.push({ key: clip.id, kind: "review", title, body, href, action: "Review" });
    } else if (clip.stage === "ready") needs.push({ key: clip.id, kind: "post", title, body: "Approved. Post it yourself, then paste the link.", href, action: "Post" });
  }
  for (const footage of db.footage) {
    if (footage.status !== "error") continue;
    needs.push({ key: footage.id, kind: "failed", title: `${footage.name} · ${campaigns.get(footage.campaignId)?.name ?? "campaign"}`, body: `The footage could not be processed: ${footage.error}`, href: `/campaigns/${footage.campaignId}`, action: "Open" });
  }
  const order = { submit: 0, failed: 1, review: 2, post: 3 } as const;
  return needs.sort((a, b) => order[a.kind] - order[b.kind]);
}

/** New pages that post a lot on day one get flagged as spam, so the pace depends on how many clips are already out. */
export function postingPace(posted: number): string {
  return posted < 6 ? "This page is new: post one or two clips a day until about six are out." : "The page is warmed up: one clip every couple of hours, never a batch at once.";
}
