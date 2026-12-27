"use client";

import { FileVideoIcon, LinkIcon, UploadIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { type DragEvent, useRef, useState } from "react";
import { fail } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createCampaign, runFactory } from "@/server/actions";

const VIDEO = /\.(mp4|mov|mkv|webm|m4v)$/i;
const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

/** Sends one file as the raw request body so the server can stream it to disk, reporting progress as it goes. */
export function uploadFootage(campaignId: string, file: File, official: boolean, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/footage?campaign=${encodeURIComponent(campaignId)}&name=${encodeURIComponent(file.name)}&official=${official ? "1" : "0"}`);
    request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) return resolve();
      let message = `${file.name} could not be uploaded`;
      try {
        message = `${file.name}: ${(JSON.parse(request.responseText) as { error: string }).error}`;
      } catch {}
      reject(new Error(message));
    };
    request.onerror = () => reject(new Error(`${file.name} could not be uploaded: the connection dropped`));
    request.send(file);
  });
}

export function FilePicker({ files, onChange, disabled }: { files: File[]; onChange: (files: File[]) => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const videos = picked.filter((file) => VIDEO.test(file.name));
    if (videos.length < picked.length) fail("Only video files can be added: MP4, MOV, MKV or WebM");
    onChange([...files, ...videos.filter((file) => !files.some((have) => have.name === file.name && have.size === file.size))]);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (!disabled) add(event.dataTransfer.files);
  };
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 py-4 text-center text-muted-foreground text-sm outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60",
          over && "border-primary bg-accent/40 text-foreground",
        )}
      >
        <UploadIcon aria-hidden className="size-4" />
        <span>Drop the campaign's footage here, or choose files</span>
        <span className="text-faint-foreground text-xs">MP4, MOV, MKV or WebM. Use the campaign's own files, not a copy from YouTube.</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="video/*,.mkv"
        multiple
        hidden
        onChange={(event) => {
          add(event.target.files);
          event.target.value = "";
        }}
      />
      {files.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {files.map((file) => (
            <li key={`${file.name}-${file.size}`} className="flex h-8 items-center gap-2 rounded-md border bg-card px-2.5 text-[13px]">
              <FileVideoIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{size(file.size)}</span>
              <Button aria-label={`Remove ${file.name}`} disabled={disabled} onClick={() => onChange(files.filter((have) => have !== file))} size="icon-xs" variant="ghost">
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The factory's front door, where a ticket used to go: paste the brief, drop the footage, and the line takes it
 * from there. The brief is read first so a brief with nothing usable in it stops here, before any upload starts.
 */
export function Intake() {
  const router = useRouter();
  const [brief, setBrief] = useState("");
  const [url, setUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const busy = status !== null;

  const start = async () => {
    if (!brief.trim() && !url.trim()) return fail("Paste the campaign brief or its link first");
    try {
      setStatus("Reading the brief");
      const created = await createCampaign({ brief, url, name: "" });
      if (!created.ok) throw new Error(created.error);
      for (const [index, file] of files.entries()) {
        const label = files.length > 1 ? `Uploading ${index + 1} of ${files.length}` : "Uploading";
        setStatus(`${label}: 0%`);
        await uploadFootage(created.value, file, true, (fraction) => setStatus(`${label}: ${Math.round(fraction * 100)}%`));
      }
      if (files.length > 0) {
        const started = await runFactory(created.value);
        if (!started.ok) throw new Error(started.error);
      }
      router.push(`/campaigns/${created.value}`);
    } catch (error) {
      fail(error instanceof Error ? error.message : "Something went wrong");
      setStatus(null);
      router.refresh();
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 shadow-xs/5">
      <textarea
        value={brief}
        onChange={(event) => setBrief(event.target.value)}
        disabled={busy}
        rows={6}
        aria-label="Campaign brief"
        placeholder="Paste the campaign brief: the pay rate, budget, rules, required caption and hashtags, everything on the campaign page."
        className="w-full resize-y rounded-md bg-transparent px-1.5 py-1 text-sm outline-none placeholder:text-muted-foreground/72 disabled:opacity-60"
      />
      <label className="flex h-8 items-center gap-2 rounded-md border bg-background px-2.5 text-[13px] focus-within:ring-2 focus-within:ring-ring">
        <LinkIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="sr-only">Campaign link</span>
        <input value={url} onChange={(event) => setUrl(event.target.value)} disabled={busy} type="url" placeholder="Campaign link (optional; read as well if it opens without a login)" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/72 disabled:opacity-60" />
      </label>
      <FilePicker files={files} onChange={setFiles} disabled={busy} />
      <div className="flex items-center justify-between gap-3">
        <p aria-live="polite" className="min-w-0 truncate text-muted-foreground text-xs tabular-nums">
          {status ?? (files.length > 0 ? "The factory reads the rules, researches hooks, then cuts and checks every clip." : "With no footage, the brief is read and scored, and you can add footage after.")}
        </p>
        <Button loading={busy} onClick={() => void start()}>
          {files.length > 0 ? "Start the factory" : "Read the brief"}
        </Button>
      </div>
    </div>
  );
}
