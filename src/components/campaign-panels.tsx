"use client";

import { XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { fail, useAction } from "@/components/action-button";
import { FilePicker, uploadFootage } from "@/components/intake";
import { Button } from "@/components/ui/button";
import { addRule, removeRule, reviewDay, runFactory } from "@/server/actions";
import type { Rule } from "@/server/types";

const field = "h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 text-[13px] outline-none placeholder:text-muted-foreground/72 focus-visible:ring-2 focus-visible:ring-ring";

const SOURCE: Record<Rule["source"], string | null> = { brief: null, rejection: "Learned from a rejection", manual: "Added by you" };

/** The checklist every clip is checked against: the brief's rules, ones learned from rejections, and any the person adds. */
export function Checklist({ campaignId, rules }: { campaignId: string; rules: Rule[] }) {
  const [text, setText] = useState("");
  const { pending, run } = useAction();
  return (
    <div className="overflow-hidden rounded-lg border">
      {rules.length === 0 ? <p className="border-b px-3 py-2.5 text-muted-foreground text-xs">The brief stated no rules. Add the ones you know.</p> : null}
      <ul>
        {rules.map((rule) => (
          <li key={rule.id} className="group flex items-start gap-2 border-b px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-pretty text-[13px]">{rule.text}</span>
              {SOURCE[rule.source] ? <span className="block text-muted-foreground text-xs">{SOURCE[rule.source]}</span> : null}
            </span>
            <Button aria-label={`Remove rule: ${rule.text}`} size="icon-xs" variant="ghost" className="text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100" onClick={() => run(() => removeRule(campaignId, rule.id))}>
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2 p-2"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => addRule(campaignId, text), () => setText(""));
        }}
      >
        <input aria-label="New rule" value={text} onChange={(event) => setText(event.target.value)} placeholder="Add a rule, or paste a rejection reason" className={field} />
        <Button type="submit" variant="outline" size="sm" loading={pending} disabled={!text.trim()}>
          Add
        </Button>
      </form>
    </div>
  );
}

/** More footage for a campaign that already exists. Uploading starts the factory on the new files. */
export function AddFootage({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [official, setOfficial] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const upload = async () => {
    try {
      for (const [index, file] of files.entries()) {
        const label = files.length > 1 ? `Uploading ${index + 1} of ${files.length}` : "Uploading";
        setStatus(`${label}: 0%`);
        await uploadFootage(campaignId, file, official, (fraction) => setStatus(`${label}: ${Math.round(fraction * 100)}%`));
      }
      const started = await runFactory(campaignId);
      if (!started.ok) throw new Error(started.error);
      setFiles([]);
    } catch (error) {
      fail(error instanceof Error ? error.message : "The upload failed");
    }
    setStatus(null);
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <FilePicker files={files} onChange={setFiles} disabled={status !== null} />
      {files.length > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={official} onChange={(event) => setOfficial(event.target.checked)} disabled={status !== null} className="size-3.5 accent-primary" />
            This is the campaign's official footage
          </label>
          <span className="flex items-center gap-3">
            {status ? <span className="text-muted-foreground text-xs tabular-nums">{status}</span> : null}
            <Button size="sm" loading={status !== null} onClick={() => void upload()}>
              Upload and cut
            </Button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** The morning check-in: paste the dashboard, get what is working and what to cut next. */
export function DailyReview({ campaigns }: { campaigns: { id: string; name: string }[] }) {
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? "");
  const [text, setText] = useState("");
  const { pending, run } = useAction();
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-xs/5"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => reviewDay(campaignId, text), () => setText(""));
      }}
    >
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={5}
        aria-label="Numbers from your dashboard"
        placeholder={"Paste from your dashboard: views per clip and which are approved, rejected or pending. For example:\nClip 1: 12,400 views, approved\nClip 2: 310 views, pending\nClip 3: rejected, caption missing #ad"}
        className="w-full resize-y rounded-md bg-transparent px-1.5 py-1 text-sm outline-none placeholder:text-muted-foreground/72"
      />
      <div className="flex items-center justify-between gap-2">
        <select aria-label="Campaign" value={campaignId} onChange={(event) => setCampaignId(event.target.value)} className="h-8 min-w-0 max-w-56 rounded-md border border-input bg-background px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {campaigns.map((campaign) => (
            <option key={campaign.id} value={campaign.id}>
              {campaign.name}
            </option>
          ))}
        </select>
        <Button type="submit" loading={pending} disabled={!text.trim()}>
          What is working?
        </Button>
      </div>
    </form>
  );
}
