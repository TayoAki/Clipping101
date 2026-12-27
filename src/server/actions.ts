"use server";

import { rm } from "node:fs/promises";
import { revalidatePath } from "next/cache";
import { addCampaign, dailyReview, learnFromRejection, runResearch, startFactory, startProduce, tellEditor } from "./pipeline";
import { background, id, inWorkspace, now, read, write } from "./store";
import type { Clip, Stage } from "./types";

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

/** Server actions report a failure as a value: a thrown error reaches the browser with its message stripped. */
async function attempt<T>(work: () => Promise<T> | T): Promise<Result<T>> {
  try {
    const value = await work();
    revalidatePath("/", "layout");
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Something went wrong" };
  }
}

const patchClip = (clipId: string, change: (clip: Clip) => void) =>
  write((db) => {
    const clip = db.clips.find((row) => row.id === clipId);
    if (!clip) throw new Error("That clip no longer exists");
    change(clip);
  });

export const createCampaign = async (input: { brief: string; url: string; name: string }) =>
  attempt(() => addCampaign({ brief: input.brief, name: input.name, url: /^https?:\/\//.test(input.url.trim()) ? input.url.trim() : null }));

export const runFactory = async (campaignId: string) => attempt(() => startFactory(campaignId));

export const researchAgain = async (campaignId: string) =>
  attempt(() => {
    const campaign = read().campaigns.find((row) => row.id === campaignId);
    background(`Research: ${campaign?.name ?? "campaign"}`, `/campaigns/${campaignId}`, async (say) => {
      say("Looking at the creator's best-performing clips");
      await runResearch(campaignId);
    });
  });

export const setJoined = async (campaignId: string, joined: boolean) =>
  attempt(() =>
    write((db) => {
      const campaign = db.campaigns.find((row) => row.id === campaignId);
      if (campaign) campaign.joined = joined;
    }),
  );

export const addRule = async (campaignId: string, text: string) =>
  attempt(() => {
    if (!text.trim()) throw new Error("Write the rule first");
    write((db) => db.campaigns.find((row) => row.id === campaignId)?.rules.push({ id: id("rule"), text: text.trim(), source: "manual" }));
  });

export const removeRule = async (campaignId: string, ruleId: string) =>
  attempt(() =>
    write((db) => {
      const campaign = db.campaigns.find((row) => row.id === campaignId);
      if (campaign) campaign.rules = campaign.rules.filter((rule) => rule.id !== ruleId);
    }),
  );

export const deleteCampaign = async (campaignId: string) =>
  attempt(async () => {
    if (read().tasks.some((task) => task.status === "running" && task.href === `/campaigns/${campaignId}`)) throw new Error("The factory is still working on this campaign. Wait for it to finish.");
    write((db) => {
      db.campaigns = db.campaigns.filter((row) => row.id !== campaignId);
      db.footage = db.footage.filter((row) => row.campaignId !== campaignId);
      db.clips = db.clips.filter((row) => row.campaignId !== campaignId);
      db.insights = db.insights.filter((row) => row.campaignId !== campaignId);
    });
    await rm(inWorkspace(campaignId), { recursive: true, force: true });
  });

export const makeClip = async (clipId: string) => attempt(() => startProduce([clipId], true));

export const editorNote = async (clipId: string, message: string) =>
  attempt(async () => {
    if (!message.trim()) throw new Error("Write a note for the editor first");
    if (read().clips.find((row) => row.id === clipId)?.stage === "rendering") throw new Error("The editor is still cutting this clip. Send the note when it is done.");
    await tellEditor(clipId, message.trim());
  });

export const moveClip = async (clipId: string, stage: Extract<Stage, "review" | "ready" | "approved">) => attempt(() => patchClip(clipId, (clip) => void (clip.stage = stage)));

export const markPosted = async (clipId: string, input: { url: string; platform: string }) =>
  attempt(() => {
    if (!/^https?:\/\/\S+$/.test(input.url.trim())) throw new Error("Paste the link to the live post");
    patchClip(clipId, (clip) => Object.assign(clip, { stage: "posted", postedUrl: input.url.trim(), platform: input.platform, postedAt: now() }));
  });

export const markSubmitted = async (clipId: string) => attempt(() => patchClip(clipId, (clip) => Object.assign(clip, { stage: "submitted", submittedAt: now() })));

export const markRejected = async (clipId: string, reason: string) =>
  attempt(async () => {
    const clip = read().clips.find((row) => row.id === clipId);
    if (!clip) throw new Error("That clip no longer exists");
    patchClip(clipId, (row) => Object.assign(row, { stage: "rejected", rejectReason: reason.trim() || null }));
    if (reason.trim()) await learnFromRejection(clip.campaignId, reason.trim());
  });

export const setViews = async (clipId: string, views: number) => attempt(() => patchClip(clipId, (clip) => void (clip.views = Number.isFinite(views) && views >= 0 ? Math.round(views) : null)));

export const discardClip = async (clipId: string) =>
  attempt(async () => {
    const clip = read().clips.find((row) => row.id === clipId);
    if (!clip) return;
    if (clip.stage === "rendering") throw new Error("The editor is still cutting this clip");
    write((db) => void (db.clips = db.clips.filter((row) => row.id !== clipId)));
    for (const file of [clip.file, ...clip.stills, clip.file?.replace(/\.mp4$/, ".txt")]) if (file) await rm(inWorkspace(file), { force: true });
  });

export const reviewDay = async (campaignId: string, pasted: string) =>
  attempt(async () => {
    if (pasted.trim().length < 10) throw new Error("Paste your views and which clips were approved, rejected or are pending");
    return dailyReview(campaignId, pasted.trim());
  });
