"use client";

import { DownloadIcon, ExternalLinkIcon, SendIcon } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ActionButton, useAction } from "@/components/action-button";
import { CopyButton } from "@/components/kit/copy-button";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { discardClip, editorNote, makeClip, markPosted, markRejected, markSubmitted, moveClip, setViews } from "@/server/actions";
import type { Clip, Note } from "@/server/types";

const field = "h-8 min-w-0 rounded-md border border-input bg-background px-2.5 text-[13px] outline-none placeholder:text-muted-foreground/72 focus-visible:ring-2 focus-visible:ring-ring";

const SUGGESTIONS = ["Start one sentence earlier", "Make the captions bigger and move them up a bit", "Give me a stronger hook", "End it one sentence sooner"];

/** The conversation with the editor. A note that asks for a change sends the clip back through the line. */
export function EditorChat({ clipId, notes, busy, detail }: { clipId: string; notes: Note[]; busy: boolean; detail: string | null }) {
  const [text, setText] = useState("");
  const { pending, run } = useAction();
  const end = useRef<HTMLDivElement>(null);
  const waiting = pending || busy;
  // Braces matter: scrollIntoView returns a promise in newer browsers, and an effect may only return a cleanup.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [notes.length, waiting]);
  const send = (message: string) => {
    if (!message.trim() || waiting) return;
    setText("");
    run(() => editorNote(clipId, message));
  };
  return (
    <div className="flex flex-col overflow-hidden rounded-lg border">
      <div className="flex max-h-72 min-h-24 flex-col gap-2 overflow-y-auto p-3 [scrollbar-width:thin]">
        {notes.length === 0 && !waiting ? <p className="text-muted-foreground text-xs">Talk to the editor the way you would to a person. Ask for a different cut, bigger captions, a new hook, or why this moment was picked.</p> : null}
        {notes.map((note, index) => (
          <p key={index} className={cn("max-w-[85%] text-pretty rounded-lg px-2.5 py-1.5 text-[13px]", note.from === "you" ? "self-end bg-primary text-primary-foreground" : "self-start bg-muted")}>
            {note.text}
          </p>
        ))}
        {waiting ? (
          <p className="flex items-center gap-2 self-start rounded-lg bg-muted px-2.5 py-1.5 text-[13px] text-muted-foreground">
            <Spinner className="size-3.5" />
            {pending ? "Reading your note" : (detail ?? "Recutting")}
          </p>
        ) : null}
        <div ref={end} />
      </div>
      {notes.length === 0 ? (
        <div className="flex flex-wrap gap-1.5 border-t px-3 py-2">
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button" disabled={waiting} onClick={() => send(suggestion)} className="h-6 cursor-pointer rounded-full border px-2 text-muted-foreground text-xs hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-60">
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="flex items-end gap-2 border-t p-2"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send(text);
        }}
      >
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send(text);
            }
          }}
          rows={1}
          aria-label="Note for the editor"
          placeholder={busy ? "The editor is cutting. Send your next note when it is done." : "Tell the editor what to change"}
          className="max-h-32 min-h-8 min-w-0 flex-1 resize-none rounded-md bg-transparent px-1.5 py-1.5 text-[13px] outline-none placeholder:text-muted-foreground/72"
        />
        <Button type="submit" aria-label="Send note" size="icon-sm" disabled={!text.trim() || waiting}>
          <SendIcon />
        </Button>
      </form>
    </div>
  );
}

export function CopyRow({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className="mt-0.5 whitespace-pre-wrap text-pretty text-[13px]">{text}</p>
      </div>
      <CopyButton text={text} label={`Copy ${label.toLowerCase()}`} className="h-7 shrink-0 px-2 text-xs" />
    </div>
  );
}

function Views({ clip }: { clip: Clip }) {
  const [views, setValue] = useState(clip.views === null ? "" : String(clip.views));
  const { pending, run } = useAction();
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => setViews(clip.id, views.trim() === "" ? Number.NaN : Number(views)));
      }}
    >
      <label className="text-muted-foreground text-xs" htmlFor="views">
        Views
      </label>
      <input id="views" inputMode="numeric" value={views} onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))} placeholder="From your dashboard" className={cn(field, "w-40 tabular-nums")} />
      <Button type="submit" variant="outline" size="sm" loading={pending}>
        Save
      </Button>
    </form>
  );
}

interface NextProps {
  clip: Clip;
  fileUrl: string | null;
  platforms: string[];
  campaignUrl: string | null;
  /** Minutes left in the campaign's submit window, when it sets one and the clip is posted. */
  minutesLeft: number | null;
  pace: string;
  detail: string | null;
}

/** The clip's one next step, by stage. Posting and submitting stay with the person: the studio never posts for them. */
export function NextAction({ clip, fileUrl, platforms, campaignUrl, minutesLeft, pace, detail }: NextProps) {
  const [url, setUrl] = useState("");
  const [platform, setPlatform] = useState(platforms[0] ?? "TikTok");
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const { pending, run } = useAction();
  const options = platforms.length > 0 ? platforms : ["TikTok", "Instagram", "YouTube Shorts"];
  const say = (text: string) => <p className="text-pretty text-muted-foreground text-xs">{text}</p>;
  const download = fileUrl ? (
    <Button variant="outline" size="sm" render={<a href={`${fileUrl}&download=clip-${clip.n}.mp4`} />}>
      <DownloadIcon />
      Download
    </Button>
  ) : null;

  if (clip.stage === "found")
    return (
      <div className="flex flex-col gap-2.5">
        {say(clip.error ? `The last edit failed: ${clip.error}` : "This moment is picked but not cut yet.")}
        <div className="flex gap-2">
          <ActionButton size="sm" action={() => makeClip(clip.id)}>
            {clip.error ? "Try again" : "Cut this clip"}
          </ActionButton>
          <ActionButton size="sm" variant="ghost" action={() => discardClip(clip.id)} goTo="/clips" confirm="Discard this moment?">
            Discard
          </ActionButton>
        </div>
      </div>
    );
  if (clip.stage === "rendering")
    return (
      <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <Spinner className="size-3.5" />
        {detail ?? "Cutting, captioning and checking"}
      </p>
    );
  if (clip.stage === "review")
    return (
      <div className="flex flex-col gap-2.5">
        {say("Watch the whole clip before it goes anywhere. Approve it, or send the editor a note below.")}
        <div className="flex flex-wrap gap-2">
          <ActionButton size="sm" action={() => moveClip(clip.id, "ready")}>
            Approve
          </ActionButton>
          <Button variant="outline" size="sm" render={<Link href={`/editor/${clip.id}`} />}>
            Open in editor
          </Button>
          {download}
          <ActionButton size="sm" variant="ghost" action={() => discardClip(clip.id)} goTo="/clips" confirm="Discard this clip and its files?">
            Discard
          </ActionButton>
        </div>
      </div>
    );
  if (clip.stage === "ready")
    return (
      <div className="flex flex-col gap-2.5">
        {say(`Post it yourself with the caption below, then paste the link. ${pace}`)}
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => markPosted(clip.id, { url, platform }));
          }}
        >
          <select aria-label="Platform" value={platform} onChange={(event) => setPlatform(event.target.value)} className={field}>
            {options.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
          <input aria-label="Link to the live post" type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Link to the live post" className={cn(field, "flex-1 basis-48")} />
          <Button type="submit" size="sm" loading={pending}>
            Posted
          </Button>
        </form>
        <div className="flex gap-2">
          {download}
          <ActionButton size="sm" variant="ghost" action={() => moveClip(clip.id, "review")}>
            Back to review
          </ActionButton>
        </div>
      </div>
    );
  if (clip.stage === "posted")
    return (
      <div className="flex flex-col gap-2.5">
        <p className={cn("text-pretty text-xs", minutesLeft !== null && minutesLeft <= 5 ? "text-destructive-foreground" : "text-muted-foreground")}>
          {minutesLeft === null ? "Submit the link on the campaign page now." : minutesLeft > 0 ? `Submit the link on the campaign page within ${minutesLeft} min.` : "The submit window has passed. Submit now and check the campaign still accepts it."} Do not edit or delete the post once it is submitted.
        </p>
        <div className="flex flex-wrap gap-2">
          <ActionButton size="sm" action={() => markSubmitted(clip.id)}>
            I submitted it
          </ActionButton>
          {clip.postedUrl ? <CopyButton text={clip.postedUrl} label="Copy the post link" className="h-7 px-2 text-xs" /> : null}
          {campaignUrl ? (
            <Button variant="outline" size="sm" render={<a href={campaignUrl} target="_blank" rel="noreferrer" />}>
              <ExternalLinkIcon />
              Campaign page
            </Button>
          ) : null}
        </div>
      </div>
    );
  return (
    <div className="flex flex-col gap-2.5">
      {clip.stage === "submitted" ? say("Waiting for the campaign's review. Record the outcome when it comes in, or paste your dashboard on Results.") : null}
      {clip.stage === "rejected" ? say(clip.rejectReason ? `Rejected: ${clip.rejectReason}. The reason is on the campaign's checklist now.` : "Rejected. No reason was recorded.") : null}
      {clip.stage === "approved" ? say("Approved. Money counts only once the campaign shows it as available, not while it is pending.") : null}
      <Views clip={clip} />
      {clip.stage === "submitted" ? (
        rejecting ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => markRejected(clip.id, reason));
            }}
          >
            <input aria-label="Rejection reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="The reason they gave" className={cn(field, "flex-1 basis-48")} />
            <Button type="submit" size="sm" variant="destructive-outline" loading={pending}>
              Record rejection
            </Button>
          </form>
        ) : (
          <div className="flex gap-2">
            <ActionButton size="sm" action={() => moveClip(clip.id, "approved")}>
              Approved
            </ActionButton>
            <Button size="sm" variant="outline" onClick={() => setRejecting(true)}>
              Rejected
            </Button>
          </div>
        )
      ) : null}
      {clip.postedUrl ? (
        <a href={clip.postedUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 self-start text-muted-foreground text-xs underline underline-offset-4 hover:text-foreground">
          {clip.platform ?? "Post"} link
          <ExternalLinkIcon aria-hidden className="size-3" />
        </a>
      ) : null}
    </div>
  );
}
