import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { probeVideo, stillsOf } from "@/server/media";
import { inWorkspace, now, read, write } from "@/server/store";

export const dynamic = "force-dynamic";

/** An export from the editor replaces the clip's file. The upload is probed first, so a bad file never overwrites a good clip. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const clip = read().clips.find((row) => row.id === id);
  if (!clip?.file) return Response.json({ error: "That clip no longer exists" }, { status: 404 });
  if (clip.stage === "rendering") return Response.json({ error: "The factory is recutting this clip. Save again when it is done." }, { status: 409 });
  const target = inWorkspace(clip.file);
  const incoming = `${target}.incoming.mp4`;
  try {
    await writeFile(incoming, Buffer.from(await request.arrayBuffer()));
    const info = await probeVideo(incoming);
    await rename(incoming, target);
    const stills = await stillsOf(target, info.seconds, inWorkspace(path.join(path.dirname(clip.file), `clip-${clip.n}-still`)));
    write((db) => {
      const row = db.clips.find((item) => item.id === clip.id);
      if (!row) return;
      Object.assign(row, { edited: true, version: row.version + 1, stills: stills.map((still) => path.relative(inWorkspace("."), still)), stage: row.stage === "ready" ? "review" : row.stage });
      row.notes.push({ from: "editor", text: `Saved your hand edit from the editor (${info.seconds.toFixed(1)}s, ${info.width} by ${info.height}). The rule check below is from before the edit, so look it over again.`, at: now() });
    });
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  } catch (error) {
    await rm(incoming, { force: true });
    return Response.json({ error: error instanceof Error ? error.message : "The export could not be saved" }, { status: 400 });
  }
}
