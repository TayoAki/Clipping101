import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { audioChunks, frameAt, OUT_H, OUT_W, probeVideo, renderClip, stillsOf } from "./media";
import { chatJson, imagePart, type Part, scrapePage, searchTikTok, transcribe } from "./services";
import { background, dirFor, id, inWorkspace, loadWords, now, read, saveWords, write } from "./store";
import type { Campaign, Check, Clip, ClipStyle, Constraints, Footage, Pay, PostCopy, Word } from "./types";

const DEFAULT_STYLE: ClipStyle = { cropX: 0.5, captionSize: 84, captionY: 0.68, showHook: true };

/** The model is asked for lists but now and then sends one string or nothing; either way the caller gets a list of strings. */
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "") : typeof value === "string" && value.trim() ? [value] : []);

const campaignOf = (campaignId: string) => {
  const campaign = read().campaigns.find((row) => row.id === campaignId);
  if (!campaign) throw new Error("That campaign no longer exists");
  return campaign;
};
const footageOf = (footageId: string) => {
  const footage = read().footage.find((row) => row.id === footageId);
  if (!footage) throw new Error("That footage no longer exists");
  return footage;
};
const clipOf = (clipId: string) => {
  const clip = read().clips.find((row) => row.id === clipId);
  if (!clip) throw new Error("That clip no longer exists");
  return clip;
};
const patchClip = (clipId: string, fields: Partial<Clip>) =>
  write((db) => {
    const clip = db.clips.find((row) => row.id === clipId);
    if (clip) Object.assign(clip, fields);
  });
const patchFootage = (footageId: string, fields: Partial<Footage>) =>
  write((db) => {
    const footage = db.footage.find((row) => row.id === footageId);
    if (footage) Object.assign(footage, fields);
  });

/* ---------------------------------------------------------------- campaigns */

/**
 * The four things that decide whether a campaign is worth joining, plus whether the creator talks. A number the
 * brief leaves out scores the middle of its range and is listed as unknown, so the person can open the campaign and check.
 */
export function scoreCampaign(pay: Pay, talking: boolean | null): { score: number; verdict: string } {
  const rate = pay.ratePer1k === null ? 12 : Math.min(30, (pay.ratePer1k / 2) * 30);
  const budget = pay.budgetUsedPct === null ? 12 : Math.max(0, 30 * (1 - pay.budgetUsedPct / 100));
  const cap = pay.capPerClip === null ? 7 : Math.min(15, (pay.capPerClip / 200) * 15);
  const floor = pay.minViews === null ? 7 : Math.max(0, 15 * (1 - Math.min(pay.minViews, 50_000) / 50_000));
  const talk = talking === null ? 5 : talking ? 10 : 0;
  const score = Math.round(rate + budget + cap + floor + talk);
  if (pay.budgetUsedPct !== null && pay.budgetUsedPct >= 80) return { score, verdict: "Skip: most of the budget is already spent" };
  if (talking === false) return { score, verdict: "Skip: not talking content, so moments cannot be picked from a transcript" };
  if (pay.ratePer1k === null || pay.budgetUsedPct === null) return { score, verdict: "Check the unknowns on the campaign page before joining" };
  return { score, verdict: score >= 60 ? "Good fit" : "Workable, but weaker than a good fit" };
}

interface Analysis {
  name: string;
  creator: string;
  talking: boolean | null;
  pay: Pay;
  constraints: Constraints;
  rules: string[];
  unknowns: string[];
}

const ANALYST = `You read a paid clipping campaign brief (Whop Content Rewards or similar) and turn it into data for a clipper.
Never guess. A value the brief does not state is null (or an empty list), and you name it in "unknowns" in plain words.
Return: {
 "name": campaign name, "creator": the creator, show or brand whose footage is clipped,
 "talking": true if the footage is mostly people talking (podcast, interview, commentary, streamer reacting), false if mostly gameplay/music/visuals, null if unclear,
 "pay": {"ratePer1k": dollars per 1,000 views, "budgetTotal": dollars, "budgetUsedPct": percent of budget already paid out 0-100, "capPerClip": max dollars one clip can earn, "minViews": views a clip needs before it earns},
 "constraints": {"minSeconds", "maxSeconds", "musicAllowed": true/false/null, "platforms": e.g. ["TikTok","Instagram","YouTube Shorts"], "requiredCaption": exact text the caption must contain or null, "hashtags": required hashtags with #, "disclosure": required disclosure such as "#ad" or null, "countries": countries the views must come from, "submitWithinMinutes": minutes after posting by which the link must be submitted, "officialFootageOnly": true/false/null},
 "rules": every rule in the brief as its own short imperative sentence, in the clipper's words (include the ones already captured in constraints),
 "unknowns": at most 5 things the brief does not say that would change whether to join or how to clip, most important first
}`;

export async function addCampaign(input: { url: string | null; brief: string; name: string }): Promise<string> {
  let brief = input.brief.trim();
  let scrapeNote: string | null = null;
  if (input.url) {
    try {
      const page = await scrapePage(input.url);
      if (page.trim().length > 200) brief = `${brief}\n\n--- Page at ${input.url} ---\n${page}`.trim();
      else scrapeNote = "The campaign page could not be read (it may need a login), so only the pasted brief was used.";
    } catch {
      scrapeNote = "The campaign page could not be read (it may need a login), so only the pasted brief was used.";
    }
  }
  if (brief.length < 40) throw new Error(scrapeNote ?? "Paste the campaign brief: there is not enough text to read the rules from.");
  const analysis = await chatJson<Analysis>(ANALYST, brief.slice(0, 60_000));
  const pay: Pay = { ratePer1k: analysis.pay?.ratePer1k ?? null, budgetTotal: analysis.pay?.budgetTotal ?? null, budgetUsedPct: analysis.pay?.budgetUsedPct ?? null, capPerClip: analysis.pay?.capPerClip ?? null, minViews: analysis.pay?.minViews ?? null };
  const c = analysis.constraints ?? ({} as Partial<Constraints>);
  const campaign: Campaign = {
    id: id("camp"),
    name: input.name.trim() || analysis.name || "Untitled campaign",
    creator: analysis.creator || "",
    url: input.url,
    brief,
    talking: analysis.talking ?? null,
    pay,
    constraints: {
      minSeconds: c.minSeconds ?? null,
      maxSeconds: c.maxSeconds ?? null,
      musicAllowed: c.musicAllowed ?? null,
      platforms: list(c.platforms),
      requiredCaption: c.requiredCaption ?? null,
      hashtags: list(c.hashtags),
      disclosure: c.disclosure ?? null,
      countries: list(c.countries),
      submitWithinMinutes: c.submitWithinMinutes ?? null,
      officialFootageOnly: c.officialFootageOnly ?? null,
    },
    rules: list(analysis.rules).map((text) => ({ id: id("rule"), text, source: "brief" as const })),
    hooks: [],
    research: null,
    ...scoreCampaign(pay, analysis.talking ?? null),
    unknowns: [...list(analysis.unknowns), ...(scrapeNote ? [scrapeNote] : [])],
    joined: false,
    createdAt: now(),
  };
  write((db) => db.campaigns.push(campaign));
  return campaign.id;
}

/* ----------------------------------------------------------------- research */

interface ResearchReply {
  patterns: string[];
  topics: string[];
  typicalSeconds: number | null;
  hooks: { text: string; why: string }[];
}

const RESEARCHER = `You study which short clips of a creator get the most views, so a clipper knows which moments to look for.
You are given the top results of a TikTok search with their captions, views and lengths. You only see captions and numbers, not the videos, so describe what the captions and numbers show and do not claim to know what happens on screen.
Return: {
 "patterns": 3-6 short findings about what the best performers have in common (how the caption/hook opens, length, framing),
 "topics": the topics that keep getting views,
 "typicalSeconds": the typical length of the top performers, or null,
 "hooks": 8-10 hook ideas for on-screen titles, each {"text": at most 9 words, written to fit this creator, "why": the pattern it follows}
}`;

export async function runResearch(campaignId: string) {
  const campaign = campaignOf(campaignId);
  const query = `${campaign.creator || campaign.name} clips`;
  let samples: Awaited<ReturnType<typeof searchTikTok>> = [];
  let note: string | null = null;
  try {
    samples = (await searchTikTok(query)).filter((video) => video.views > 0).sort((a, b) => b.views - a.views).slice(0, 25);
  } catch (error) {
    note = `TikTok search failed (${error instanceof Error ? error.message : "unreachable"}), so these hooks come from the brief alone.`;
  }
  if (samples.length === 0 && !note) note = "TikTok search found no clips for this creator, so these hooks come from the brief alone.";
  const listing = samples.map((video, index) => `${index + 1}. ${video.views.toLocaleString("en-US")} views, ${video.seconds}s, @${video.author}: ${video.desc.slice(0, 220)}`).join("\n");
  const reply = await chatJson<ResearchReply>(RESEARCHER, `Creator: ${campaign.creator || campaign.name}\nCampaign rules:\n${campaign.rules.map((rule) => `- ${rule.text}`).join("\n")}\n\nTop clips for "${query}":\n${listing || "(none found)"}`);
  write((db) => {
    const row = db.campaigns.find((item) => item.id === campaignId);
    if (!row) return;
    row.research = { at: now(), query, patterns: list(reply.patterns), topics: list(reply.topics), typicalSeconds: reply.typicalSeconds ?? null, samples: samples.slice(0, 12), note };
    row.hooks = (Array.isArray(reply.hooks) ? reply.hooks : []).filter((hook) => hook?.text).map((hook) => ({ id: id("hook"), text: hook.text, why: hook.why ?? "" }));
  });
}

/* ------------------------------------------------------------------ footage */

export interface Sentence {
  text: string;
  start: number;
  end: number;
  first: number;
  last: number;
}

/** Sentences are the unit moments are picked in, so a clip never opens or ends mid-thought. */
export function sentencesOf(words: Word[]): Sentence[] {
  const sentences: Sentence[] = [];
  let first = 0;
  for (const [index, word] of words.entries()) {
    const next = words[index + 1];
    const long = index - first >= 28;
    if (!next || /[.!?]["')]?$/.test(word.w) || next.s - word.e > 0.9 || long) {
      const slice = words.slice(first, index + 1);
      sentences.push({ text: slice.map((item) => item.w).join(" "), start: slice[0]?.s ?? 0, end: word.e, first, last: index });
      first = index + 1;
    }
  }
  return sentences;
}

async function transcribeFootage(footageId: string, say: (detail: string) => void) {
  const footage = footageOf(footageId);
  patchFootage(footageId, { status: "transcribing", error: null });
  try {
    const { dir, chunks } = await audioChunks(inWorkspace(footage.file), footage.seconds);
    try {
      const words: Word[] = [];
      for (const [index, chunk] of chunks.entries()) {
        say(`Transcribing ${footage.name}${chunks.length > 1 ? `, part ${index + 1} of ${chunks.length}` : ""}`);
        for (const word of await transcribe(chunk.file)) words.push({ w: word.w, s: word.s + chunk.offset, e: word.e + chunk.offset });
      }
      if (words.length === 0) throw new Error("No speech was found in this video");
      saveWords(footage.campaignId, footageId, words);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    patchFootage(footageId, { status: "finding" });
    say(`Picking moments in ${footage.name}`);
    await findMoments(footageId);
    patchFootage(footageId, { status: "transcribed" });
  } catch (error) {
    patchFootage(footageId, { status: "error", error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

/**
 * The factory line for one campaign: research hooks if there are none, transcribe every new upload, pick its
 * moments, then edit and check every clip that has not been made yet. Safe to run again; finished work is skipped.
 */
export function startFactory(campaignId: string) {
  const campaign = campaignOf(campaignId);
  if (read().tasks.some((task) => task.status === "running" && task.href === `/campaigns/${campaignId}` && task.label.startsWith("Factory"))) return;
  background(`Factory: ${campaign.name}`, `/campaigns/${campaignId}`, async (say) => {
    const failures: string[] = [];
    const attempt = async (work: () => Promise<void>) => work().catch((error: unknown) => void failures.push(error instanceof Error ? error.message : String(error)));
    if (campaignOf(campaignId).hooks.length === 0) {
      say("Researching what gets views");
      await attempt(() => runResearch(campaignId));
    }
    for (const footage of read().footage.filter((row) => row.campaignId === campaignId && (row.status === "uploaded" || row.status === "error"))) await attempt(() => transcribeFootage(footage.id, say));
    const pending = read().clips.filter((clip) => clip.campaignId === campaignId && clip.stage === "found" && !clip.error);
    for (const clip of pending) patchClip(clip.id, { stage: "rendering" });
    for (const [index, clip] of pending.entries()) await attempt(() => produce(clip.id, { relocate: true }, (detail) => say(`Clip ${index + 1} of ${pending.length}: ${detail}`)));
    if (failures.length > 0) throw new Error(failures.join(" · "));
  });
}

interface Moment {
  from: number;
  to: number;
  hook: string;
  reason: string;
}

const PICKER = `You pick the moments in a transcript that will work as short vertical clips.
The transcript is numbered sentences with their start times. A good moment is a strong opinion, a surprising number, a story with a twist, or an argument, and it matches one of the proven hooks.
Each clip must make sense to someone who has seen nothing else: never start on a sentence that leans on what came before ("That's why I stopped doing it"); start one sentence earlier instead. End on a finished thought.
Return an array, best first, of {"from": first sentence number, "to": last sentence number, "hook": on-screen title of at most 9 words that is true to what is said, "reason": one line on why this moment}.
Do not overlap moments. Do not invent quotes: the hook must be supported by the words spoken.`;

export async function findMoments(footageId: string) {
  const footage = footageOf(footageId);
  const campaign = campaignOf(footage.campaignId);
  const words = loadWords(footage.campaignId, footageId);
  const sentences = sentencesOf(words);
  const min = campaign.constraints.minSeconds ?? 15;
  const max = campaign.constraints.maxSeconds ?? 59;
  const want = Math.max(1, Math.min(12, Math.round(footage.seconds / 90) + 1));
  const transcript = sentences.map((sentence, index) => `${index} [${sentence.start.toFixed(1)}s] ${sentence.text}`).join("\n");
  const brief = `Creator: ${campaign.creator || campaign.name}
Each clip must run between ${min} and ${max} seconds.
Pick up to ${want} moments; fewer if fewer are good.
Proven hooks from research:\n${campaign.hooks.map((hook) => `- ${hook.text} (${hook.why})`).join("\n") || "(none yet)"}
Topics that get views: ${campaign.research?.topics.join(", ") || "(unknown)"}
Rules:\n${campaign.rules.map((rule) => `- ${rule.text}`).join("\n") || "(none)"}

Transcript:\n${transcript}`;
  const moments = await chatJson<Moment[]>(PICKER, brief, 6000);
  write((db) => {
    let n = db.clips.filter((clip) => clip.campaignId === campaign.id).reduce((top, clip) => Math.max(top, clip.n), 0);
    for (const moment of Array.isArray(moments) ? moments : []) {
      const first = sentences[moment.from];
      const last = sentences[moment.to];
      if (!first || !last || last.end <= first.start) continue;
      const start = Math.max(0, first.start - 0.15);
      // A moment over the limit is cut back to the last sentence that fits rather than dropped.
      let end = last.end;
      for (let index = moment.to; index > moment.from && end - start > max; index--) end = sentences[index - 1]?.end ?? end;
      n += 1;
      db.clips.push({
        id: id("clip"), campaignId: campaign.id, footageId, n, start, end: Math.min(footage.seconds, end + 0.25),
        hook: moment.hook, reason: moment.reason, stage: "found", style: { ...DEFAULT_STYLE }, version: 0, file: null, stills: [], edited: false,
        checks: [], visual: null, copy: null, platform: null, postedUrl: null, postedAt: null, submittedAt: null, views: null, rejectReason: null, error: null, notes: [], createdAt: now(),
      });
    }
  });
}

/* ------------------------------------------------------------------- render */

/** Where the speaker stands in the frame, so the vertical crop keeps them in the middle. Falls back to the centre. */
async function locateSpeaker(clip: Clip, footage: Footage): Promise<number> {
  if (footage.width / footage.height <= OUT_W / OUT_H) return 0.5;
  const frame = inWorkspace(path.join(dirFor(clip.campaignId, "clips"), `${clip.id}-probe.jpg`));
  try {
    await frameAt(inWorkspace(footage.file), (clip.start + clip.end) / 2, frame, 768);
    const reply = await chatJson<{ x: number | null }>(
      `You are framing a vertical crop of a landscape video frame. Return {"x": the horizontal position of the face of the person who is speaking or most prominent, from 0 (left edge) to 1 (right edge)}. If two people share the frame equally, return the point between them. If there is no person, return {"x": null}.`,
      [{ type: "text", text: "Where is the speaker?" }, await imagePart(frame)],
      200,
    );
    return typeof reply.x === "number" && reply.x >= 0 && reply.x <= 1 ? reply.x : 0.5;
  } catch {
    return 0.5;
  } finally {
    await rm(frame, { force: true });
  }
}

interface Review {
  copy: PostCopy;
  checks: { rule: string; pass: boolean | null; note: string }[];
  visual: string | null;
}

const REVIEWER = `You are the last check before a clip is posted for a paid clipping campaign, and you write its post copy.
You get the campaign's rules, the words spoken in the clip, its on-screen hook, and three still frames from the finished vertical clip.
Return: {
 "copy": {"caption": the post caption, following any required caption text exactly, without hashtags, "hashtags": the hashtags to post with (# included; all required ones first), "disclosure": the disclosure the campaign requires, or null if none is required, "whopTitle": a short title for the submission},
 "checks": one entry per rule given, in order: {"rule": the rule, "pass": true if the clip and copy follow it, false if they break it, null if it cannot be judged from what you were given (for example where the views come from), "note": one short line; for null say what the person must check themselves},
 "visual": null if the stills look right, otherwise one line naming the problem: captions covering a face, a speaker cut off by the crop, a watermark or logo from another app, unreadable text
}
The studio that made this clip adds no music, no sound effects and no watermark: it only cuts the footage, crops it and burns in captions and the title. Rules about those pass unless a still shows otherwise.
A rule about something that happens when or after the clip is posted (which platform, how fast the link is submitted, where views come from, not deleting the post, how the page looks, how pay works) is null, with a note of at most ten words saying what the person does.
Be strict and honest: a rule you cannot verify is null, never true.`;

async function reviewClip(clip: Clip, campaign: Campaign, footage: Footage, spoken: string, stills: string[]): Promise<{ checks: Check[]; copy: PostCopy; visual: string | null }> {
  const seconds = clip.end - clip.start;
  const { minSeconds: min, maxSeconds: max, officialFootageOnly } = campaign.constraints;
  const measured: Check[] = [
    { rule: "Vertical 9:16 at 1080 by 1920", pass: true, note: `Rendered at ${OUT_W} by ${OUT_H}` },
    { rule: min !== null || max !== null ? `Length ${min ?? 0} to ${max ?? "any"} seconds` : "Length", pass: (min === null || seconds >= min) && (max === null || seconds <= max), note: `${seconds.toFixed(1)} seconds${min === null && max === null ? "; the brief sets no limit" : ""}` },
    { rule: "No music or watermark added", pass: true, note: "The studio adds neither; only captions and the hook title are burned in" },
    {
      rule: "Made from the campaign's own footage",
      pass: footage.official ? true : officialFootageOnly === false ? true : officialFootageOnly === null ? null : false,
      note: footage.official ? "Marked as the campaign's official footage" : officialFootageOnly === null ? "The footage is not marked official and the brief does not say whether that matters" : officialFootageOnly ? "The footage is not marked as official; clips from other copies get rejected" : "The brief allows other footage",
    },
  ];
  const parts: Part[] = [
    {
      type: "text",
      text: `Rules:\n${campaign.rules.map((rule, index) => `${index + 1}. ${rule.text}${rule.source === "rejection" ? " (learned from a rejected clip)" : ""}`).join("\n") || "(none)"}
Required caption text: ${campaign.constraints.requiredCaption ?? "none"}
Required hashtags: ${campaign.constraints.hashtags.join(" ") || "none"}
Required disclosure: ${campaign.constraints.disclosure ?? "none"}
Platforms that count: ${campaign.constraints.platforms.join(", ") || "not stated"}
Creator: ${campaign.creator || campaign.name}
On-screen hook: ${clip.hook}
Length: ${seconds.toFixed(1)} seconds
Words spoken: ${spoken}`,
    },
    ...(await Promise.all(stills.map((file) => imagePart(inWorkspace(file))))),
  ];
  const review = await chatJson<Review>(REVIEWER, parts, 3000);
  if (!review.copy?.caption) throw new Error("The rule check came back without post copy. Try the clip again.");
  const copy: PostCopy = { caption: review.copy.caption, hashtags: list(review.copy.hashtags), disclosure: review.copy.disclosure || null, whopTitle: review.copy.whopTitle || clip.hook };
  const checks = (Array.isArray(review.checks) ? review.checks : []).filter((check) => check?.rule).map((check) => ({ rule: check.rule, pass: typeof check.pass === "boolean" ? check.pass : null, note: check.note ?? "" }));
  return { checks: [...measured, ...checks], copy, visual: typeof review.visual === "string" && review.visual.trim() ? review.visual : null };
}

const copyText = (clip: Clip, copy: PostCopy) =>
  `CAPTION\n${[copy.caption, copy.disclosure, copy.hashtags.join(" ")].filter(Boolean).join("\n\n")}\n\nWHOP TITLE\n${copy.whopTitle}\n\nHOOK\n${clip.hook}\n`;

/** Cut, reframe, caption, title, take stills, check against the rules and write the copy: one clip, start to finish. */
export async function produce(clipId: string, options: { relocate: boolean }, say: (detail: string) => void = () => {}) {
  const clip = clipOf(clipId);
  const footage = footageOf(clip.footageId);
  const campaign = campaignOf(clip.campaignId);
  try {
    const style = { ...clip.style };
    if (options.relocate) {
      say("Finding the speaker");
      style.cropX = await locateSpeaker(clip, footage);
    }
    const words = loadWords(clip.campaignId, clip.footageId);
    const dir = dirFor(clip.campaignId, "clips");
    const file = path.join(dir, `clip-${clip.n}.mp4`);
    say("Cutting and captioning");
    await renderClip({ source: inWorkspace(footage.file), width: footage.width, height: footage.height, start: clip.start, end: clip.end, words, hook: clip.hook, style, outFile: inWorkspace(file) });
    const stills = await stillsOf(inWorkspace(file), clip.end - clip.start, inWorkspace(path.join(dir, `clip-${clip.n}-still`)));
    const relative = stills.map((still) => path.relative(inWorkspace("."), still));
    patchClip(clipId, { style, file, stills: relative, edited: false, version: clip.version + 1 });
    say("Checking the rules and writing the caption");
    const spoken = words.filter((word) => word.e > clip.start && word.s < clip.end).map((word) => word.w).join(" ");
    const review = await reviewClip({ ...clip, style }, campaign, footage, spoken, relative);
    await writeFile(inWorkspace(path.join(dir, `clip-${clip.n}.txt`)), copyText(clip, review.copy));
    patchClip(clipId, { ...review, stage: "review", error: null });
  } catch (error) {
    patchClip(clipId, { stage: clip.file ? "review" : "found", error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

export function startProduce(clipIds: string[], relocate: boolean) {
  if (clipIds.length === 0) return;
  const first = clipOf(clipIds[0] as string);
  for (const clipId of clipIds) patchClip(clipId, { stage: "rendering", error: null });
  background(clipIds.length === 1 ? `Edit clip ${first.n}` : `Edit ${clipIds.length} clips`, clipIds.length === 1 ? `/clips/${first.id}` : `/campaigns/${first.campaignId}`, async (say) => {
    const failures: string[] = [];
    for (const [index, clipId] of clipIds.entries()) {
      const prefix = clipIds.length > 1 ? `Clip ${index + 1} of ${clipIds.length}: ` : "";
      await produce(clipId, { relocate }, (detail) => say(prefix + detail)).catch((error: unknown) => failures.push(error instanceof Error ? error.message : String(error)));
    }
    if (failures.length > 0) throw new Error(failures.length === clipIds.length ? (failures[0] as string) : `${failures.length} of ${clipIds.length} clips failed: ${failures[0]}`);
  });
}

/* -------------------------------------------------------------------- recut */

interface Recut {
  change: boolean;
  reply: string;
  from: number;
  to: number;
  hook: string;
  captionSize: number;
  captionY: number;
  cropX: number;
  showHook: boolean;
}

const EDITOR = `You are the video editor on a short vertical clip, talking with the person you cut it for. They speak to you the way they would to any editor: "start one sentence earlier", "make the captions bigger and move them up a bit", "the hook is weak", "why did you pick this moment?".
You get the conversation so far, the clip's cut as sentence numbers, the sentences around it, its style and why the moment was picked.
Return: {"change": true if their message asks for a change to the clip, false if it is only a question or comment, "reply": what you say back, one or two plain sentences: what you changed, or the answer, "from": first sentence number, "to": last sentence number, "hook": on-screen title (at most 9 words, true to what is said), "captionSize": caption font size in pixels on a 1080x1920 frame (60-130), "captionY": vertical position of the captions from 0 top to 1 bottom (0.3-0.85), "cropX": horizontal centre of the crop 0 left to 1 right, "showHook": whether the title shows}.
Always return every setting. Change only what was asked for and keep the rest exactly as it is. If a request cannot be done with these settings (adding music, B-roll, zooms, colour), say so in the reply, set "change" to false, and point them to the Editor button for hand edits.`;

/** One message to the editor. A request for a change updates the cut or style and sends the clip back through the line. */
export async function tellEditor(clipId: string, message: string): Promise<void> {
  const clip = clipOf(clipId);
  const campaign = campaignOf(clip.campaignId);
  const say = (from: "you" | "editor", text: string) => write((db) => db.clips.find((row) => row.id === clipId)?.notes.push({ from, text, at: now() }));
  say("you", message);
  try {
    const sentences = sentencesOf(loadWords(clip.campaignId, clip.footageId));
    const from = Math.max(0, sentences.findIndex((sentence) => sentence.end > clip.start + 0.2));
    let to = sentences.findLastIndex((sentence) => sentence.start < clip.end - 0.3);
    if (to < from) to = from;
    const around = sentences.map((sentence, index) => ({ sentence, index })).slice(Math.max(0, from - 6), to + 7);
    const max = campaign.constraints.maxSeconds;
    const reply = await chatJson<Recut>(
      EDITOR,
      `Conversation so far:\n${clip.notes.slice(-8).map((note) => `${note.from === "you" ? "Them" : "You"}: ${note.text}`).join("\n") || "(this is their first note)"}

Current cut: sentences ${from} to ${to} (${(clip.end - clip.start).toFixed(1)}s)${max ? `; the campaign allows at most ${max}s` : ""}
Current style: ${JSON.stringify({ hook: clip.hook, ...clip.style })}
Why this moment was picked: ${clip.reason}
${clip.visual ? `Problem seen in the stills: ${clip.visual}\n` : ""}Sentences:\n${around.map(({ sentence, index }) => `${index}${index >= from && index <= to ? " *" : ""} [${sentence.start.toFixed(1)}s-${sentence.end.toFixed(1)}s] ${sentence.text}`).join("\n")}
(* marks sentences in the clip now)

Their message: ${message}`,
      900,
    );
    if (!reply.change) return void say("editor", reply.reply || "Noted.");
    const first = sentences[reply.from] ?? sentences[from];
    const last = sentences[reply.to] ?? sentences[to];
    if (!first || !last || last.end <= first.start) return void say("editor", "I could not make a usable cut from that. Tell me which sentence to start and end on.");
    const clamp = (value: number, low: number, high: number, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback);
    // Sentence numbers that did not move keep their exact times, so a style-only note never shifts the cut.
    patchClip(clipId, {
      start: reply.from === from ? clip.start : Math.max(0, first.start - 0.15),
      end: reply.to === to ? clip.end : last.end + 0.25,
      hook: reply.hook || clip.hook,
      style: { cropX: clamp(reply.cropX, 0, 1, clip.style.cropX), captionSize: Math.round(clamp(reply.captionSize, 48, 140, clip.style.captionSize)), captionY: clamp(reply.captionY, 0.2, 0.9, clip.style.captionY), showHook: reply.showHook ?? clip.style.showHook },
    });
    say("editor", reply.reply || "Recutting now.");
    startProduce([clipId], false);
  } catch (error) {
    say("editor", `I could not act on that: ${error instanceof Error ? error.message : "something went wrong"}.`);
  }
}

/* --------------------------------------------------------------- daily loop */

interface Daily {
  working: string[];
  doMore: string[];
  stop: string[];
  budgetNote: string | null;
  clips: { n: number; views: number | null; status: "approved" | "rejected" | "pending" | null; rejectReason: string | null }[];
  newHooks: { text: string; why: string }[];
}

const COACH = `You are reviewing yesterday's numbers for a clipper on one campaign.
You get the clips (number, hook, how it opens, length, current status) and whatever the clipper pasted from their dashboard: views per clip, which were approved, rejected or are pending, maybe the budget left.
Return: {
 "working": what the better-performing clips have in common, grounded in the numbers given (name the clips),
 "doMore": concrete instructions for the next batch,
 "stop": what to stop doing,
 "budgetNote": one line if the pasted text says anything about the campaign's budget running low or a deadline, else null,
 "clips": for every clip the pasted text mentions: {"n": clip number, "views": number or null, "status": "approved"|"rejected"|"pending"|null, "rejectReason": the stated reason or null},
 "newHooks": 3-5 new hook ideas {"text","why"} that follow what is working
}
Keep "working", "doMore" and "stop" to at most 3 lines each, one sentence per line. With few clips or few views, say plainly that it is too early to conclude much. Do not invent numbers.`;

export async function dailyReview(campaignId: string, pasted: string): Promise<string> {
  const campaign = campaignOf(campaignId);
  const clips = read().clips.filter((clip) => clip.campaignId === campaignId && clip.stage !== "found");
  const words = new Map<string, Word[]>();
  const opening = (clip: Clip) => {
    if (!words.has(clip.footageId)) words.set(clip.footageId, loadWords(campaignId, clip.footageId));
    return (words.get(clip.footageId) ?? []).filter((word) => word.s >= clip.start - 0.2).slice(0, 14).map((word) => word.w).join(" ");
  };
  const listing = clips.map((clip) => `Clip ${clip.n}: hook "${clip.hook}"; opens "${opening(clip)}"; ${(clip.end - clip.start).toFixed(0)}s; ${clip.stage}${clip.views !== null ? `; ${clip.views} views on record` : ""}${clip.postedUrl ? `; ${clip.postedUrl}` : ""}`).join("\n");
  const reply = await chatJson<Daily>(COACH, `Campaign: ${campaign.name} (${campaign.creator})\n\nClips:\n${listing || "(none posted yet)"}\n\nPasted from the dashboard:\n${pasted}`, 3000);
  const reasons: { clipId: string; reason: string }[] = [];
  const insightId = id("ins");
  write((db) => {
    db.insights.push({ id: insightId, campaignId, at: now(), input: pasted, working: list(reply.working), doMore: list(reply.doMore), stop: list(reply.stop), budgetNote: reply.budgetNote ?? null });
    const row = db.campaigns.find((item) => item.id === campaignId);
    if (row) for (const hook of Array.isArray(reply.newHooks) ? reply.newHooks : []) if (hook?.text) row.hooks.unshift({ id: id("hook"), text: hook.text, why: hook.why ?? "" });
    for (const update of Array.isArray(reply.clips) ? reply.clips : []) {
      const clip = db.clips.find((item) => item.campaignId === campaignId && item.n === update.n);
      if (!clip) continue;
      if (typeof update.views === "number") clip.views = update.views;
      // Only a clip that was actually posted can be approved or rejected.
      if (clip.stage === "posted" || clip.stage === "submitted" || clip.stage === "approved" || clip.stage === "rejected") {
        if (update.status === "approved") clip.stage = "approved";
        if (update.status === "rejected") {
          clip.stage = "rejected";
          if (update.rejectReason && update.rejectReason !== clip.rejectReason) {
            clip.rejectReason = update.rejectReason;
            reasons.push({ clipId: clip.id, reason: update.rejectReason });
          }
        }
      }
    }
  });
  for (const { reason } of reasons) await learnFromRejection(campaignId, reason);
  return insightId;
}

/** A rejection reason becomes a rule on the checklist, so the same mistake is caught before the next post. */
export async function learnFromRejection(campaignId: string, reason: string) {
  const campaign = campaignOf(campaignId);
  const reply = await chatJson<{ rule: string | null }>(
    `A clip was rejected from a paid clipping campaign. Turn the stated reason into one checklist rule: a short imperative sentence a clipper can check before posting. If one of the existing rules already says the same thing, return {"rule": null}. Otherwise return {"rule": "..."}.`,
    `Existing rules:\n${campaign.rules.map((rule) => `- ${rule.text}`).join("\n") || "(none)"}\n\nRejection reason: ${reason}`,
    300,
  );
  if (!reply.rule) return;
  write((db) => db.campaigns.find((item) => item.id === campaignId)?.rules.push({ id: id("rule"), text: reply.rule as string, source: "rejection" }));
}

/* ---------------------------------------------------------------- utilities */

export async function registerFootage(campaignId: string, name: string, relativeFile: string, official: boolean): Promise<string> {
  const info = await probeVideo(inWorkspace(relativeFile));
  if (!info.hasAudio) throw new Error("This video has no audio track, so there is nothing to transcribe");
  const footage: Footage = { id: id("foot"), campaignId, name, file: relativeFile, official, seconds: info.seconds, width: info.width, height: info.height, status: "uploaded", error: null, createdAt: now() };
  write((db) => db.footage.push(footage));
  return footage.id;
}
