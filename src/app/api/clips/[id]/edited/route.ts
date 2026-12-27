import { createWriteStream } from "node:fs";
import { rename, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { revalidatePath } from "next/cache";
import { probeVideo, stillsOf, toMp4 } from "@/server/media";
import { inWorkspace, now, read, write } from "@/server/store";

export const dynamic = "force-dynamic";

const quiet = (file: string) => unlink(file).catch(() => undefined);

/**
 * An export from the editor replaces the clip's file. The upload is probed and, unless it is already an H.264 MP4,
 * converted before anything is swapped, so a bad or half-sent file never overwrites a good clip.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const clip = read().clips.find((row) => row.id === id);
  if (!clip?.file) return Response.json({ error: "That clip no longer exists" }, { status: 404 });
  if (clip.stage === "rendering") return Response.json({ error: "The factory is recutting this clip. Save again when it is done." }, { status: 409 });
  if (!request.body) return Response.json({ error: "No file was sent" }, { status: 400 });
  const target = inWorkspace(clip.file);
  const incoming = `${target}.incoming`;
  const converted = `${target}.converted.mp4`;
  try {
    await pipeline(Readable.fromWeb(request.body as unknown as NodeStream), createWriteStream(incoming));
    const sent = await probeVideo(incoming);
    const ready = sent.codec === "h264" && new URL(request.url).searchParams.get("name")?.toLowerCase().endsWith(".mp4");
    if (ready) await rename(incoming, target);
    else {
      await toMp4(incoming, converted);
      await rename(converted, target);
    }
    const info = await probeVideo(target);
    const stills = await stillsOf(target, info.seconds, inWorkspace(path.join(path.dirname(clip.file), `clip-${clip.n}-still`)));
    write((db) => {
      const row = db.clips.find((item) => item.id === clip.id);
      if (!row) return;
      Object.assign(row, { edited: true, version: row.version + 1, stills: stills.map((still) => path.relative(inWorkspace("."), still)), stage: row.stage === "ready" ? "review" : row.stage });
      row.notes.push({ from: "editor", text: `Saved your hand edit from the timeline editor (${info.seconds.toFixed(1)}s, ${info.width} by ${info.height}). The rule check ran before the edit, so look it over again. A note to me from here recuts from the original footage and replaces the hand edit.`, at: now() });
    });
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "The export could not be saved" }, { status: 400 });
  } finally {
    await quiet(incoming);
    await quiet(converted);
  }
}
