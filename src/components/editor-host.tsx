"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fail } from "@/components/action-button";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toastManager } from "@/components/ui/toast";

/** The slice of FilmCraft's page API the studio drives. The frame is same-origin, so it is called directly. */
interface FilmCraft {
  importUrl(url: string, name?: string): Promise<{ items?: unknown[]; errors?: unknown[] }>;
  execute(command: string, params?: Record<string, unknown>): Promise<unknown>;
}

interface Export {
  name: string;
  bytes: ArrayBuffer;
}

const VIDEO = /\.(mp4|m4v|mov)$/i;
const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;

function download(name: string, bytes: ArrayBuffer) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * FilmCraft in a frame, in its host mode: instead of downloading, it hands every file it writes to this page.
 * The clip is put on a timeline when the editor is ready, and a video it exports can replace the clip.
 */
export function EditorHost({ clipId, clipName, fileUrl }: { clipId: string; clipName: string; fileUrl: string }) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "opening" | "ready" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);
  const [exported, setExported] = useState<Export | null>(null);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  /** True while an export started by the Export and save button is running: its file is saved without asking again. */
  const auto = useRef(false);
  const controls = () => (frame.current?.contentWindow as (Window & { filmcraft?: FilmCraft }) | null | undefined)?.filmcraft;

  const save = async (file: Export) => {
    setSaving(true);
    setProgress("Saving the edit to the clip");
    try {
      const response = await fetch(`/api/clips/${clipId}/edited?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file.bytes });
      if (!response.ok) throw new Error(((await response.json()) as { error?: string }).error ?? "The export could not be saved");
      toastManager.add({ title: "Saved as the clip", type: "success" });
      router.push(`/clips/${clipId}`);
      router.refresh();
    } catch (cause) {
      fail(cause instanceof Error ? cause.message : "The export could not be saved");
      setExported(file);
      setSaving(false);
      setProgress(null);
    }
  };

  /**
   * Exports the open sequence and saves it as the clip. H.264 is asked for first; this FilmCraft build cannot encode
   * it in the browser, so the export falls back to ProRes, which the server converts to an MP4 on the way in.
   */
  const exportNow = async () => {
    const editor = controls();
    if (!editor) return fail("The editor is not ready yet");
    const name = clipName.replace(/\.mp4$/, "");
    setProgress("Starting the export");
    auto.current = true;
    let job: number | undefined;
    try {
      const started = await editor.execute("file.exportMedia", { format: "h264", path: `/exports/${name}.mp4` }).catch(() => editor.execute("file.exportMedia", { format: "prores", proresProfile: "proxy", path: `/exports/${name}.mov` }));
      job = (started as { job?: number }).job;
    } catch (cause) {
      auto.current = false;
      setProgress(null);
      return fail(`The export did not start: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
    // The finished file arrives as a save message. Until then the job list says how far along it is.
    while (auto.current) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const jobs = (await editor.execute("jobs.list").catch(() => [])) as { id: number; progress?: number; finished?: boolean; result?: unknown; status?: string }[];
      const mine = jobs.find((row) => row.id === job);
      if (!mine || !auto.current) break;
      if (mine.finished) {
        if (!mine.result) {
          auto.current = false;
          setProgress(null);
          fail(`The export stopped: ${mine.status ?? "no reason given"}`);
        }
        break;
      }
      setProgress(`Exporting, ${Math.round((mine.progress ?? 0) * 100)}%. Keep this tab open and in front.`);
    }
  };

  // The message listener is set up once, so it reaches the current save through a ref.
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    let opened = false;
    const open = async () => {
      const editor = controls();
      if (!editor) throw new Error("The editor did not expose its controls");
      // The editor fetches the clip itself: a File made in this page is not a File to code running in the frame.
      const result = await editor.importUrl(new URL(fileUrl, window.location.href).href, clipName);
      const item = result.items?.[0];
      if (item === undefined) throw new Error("The editor could not read the clip");
      // A sequence that matches the clip, with the clip already on it, so the timeline opens ready to cut.
      await editor.execute("file.newSequence", { fromItem: item, name: clipName.replace(/\.mp4$/, "") });
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const message = event.data as { type?: string; name?: string; bytes?: ArrayBuffer; error?: string };
      if (message.type === "filmcraft:ready" && !opened) {
        opened = true;
        setState("opening");
        open()
          .then(() => setState("ready"))
          .catch((cause: unknown) => {
            setState("ready");
            fail(`${cause instanceof Error ? cause.message : "The clip did not open"}. Use File, Import inside the editor instead.`);
          });
      } else if (message.type === "filmcraft:failed") {
        setState("failed");
        setError(message.error ?? "The editor could not start in this browser");
      } else if (message.type === "filmcraft:save" && message.name && message.bytes) {
        // Only a video can become the clip. Projects, captions and stills go to the downloads folder as usual.
        if (!VIDEO.test(message.name)) download(message.name, message.bytes);
        else if (auto.current) {
          auto.current = false;
          void saveRef.current({ name: message.name, bytes: message.bytes });
        } else setExported({ name: message.name, bytes: message.bytes });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [clipName, fileUrl]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {exported ? (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-accent/40 px-4 py-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium">{exported.name}</span>
            <span className="text-muted-foreground"> exported, {megabytes(exported.bytes.byteLength)}. Replace the clip with it?</span>
          </span>
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => download(exported.name, exported.bytes)}>
            Download instead
          </Button>
          <Button size="sm" loading={saving} onClick={() => void save(exported)}>
            Save as the clip
          </Button>
        </div>
      ) : null}
      {state === "ready" && !exported ? (
        <div className="flex shrink-0 items-center gap-3 border-b px-4 py-1.5 text-[13px]">
          <span aria-live="polite" className="min-w-0 flex-1 truncate text-muted-foreground tabular-nums">
            {progress ?? "Cut, grade and mix on the timeline. Export when you are done and the edit replaces the clip."}
          </span>
          <Button size="sm" loading={progress !== null} onClick={() => void exportNow()}>
            Export and save
          </Button>
        </div>
      ) : null}
      {state === "failed" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="font-medium">The editor could not start</p>
          <p className="max-w-sm text-pretty text-muted-foreground text-sm">{error} It needs a browser with WebGPU or WebGL2, such as a current Chrome, Edge or Safari.</p>
        </div>
      ) : (
        <>
          {state !== "ready" ? (
            <p className="pointer-events-none absolute top-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-[13px] text-muted-foreground shadow-xs/5">
              <Spinner className="size-3.5" />
              {state === "loading" ? "Starting the editor" : "Putting the clip on a timeline"}
            </p>
          ) : null}
          <iframe ref={frame} src="/editor/index.html?host=parent" title="FilmCraft video editor" allow="fullscreen; clipboard-read; clipboard-write" className="min-h-0 w-full flex-1 border-0" />
        </>
      )}
    </div>
  );
}
