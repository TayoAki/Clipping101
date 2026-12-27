import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeStream } from "node:stream/web";
import { registerFootage } from "@/server/pipeline";
import { dirFor, id, inWorkspace, read } from "@/server/store";

export const dynamic = "force-dynamic";

/** The upload is the raw request body, streamed to disk, so a two-hour podcast never sits in memory. */
export async function POST(request: Request) {
  const query = new URL(request.url).searchParams;
  const campaignId = query.get("campaign") ?? "";
  if (!read().campaigns.some((campaign) => campaign.id === campaignId)) return Response.json({ error: "That campaign no longer exists" }, { status: 404 });
  if (!request.body) return Response.json({ error: "No file was sent" }, { status: 400 });
  const name = (query.get("name") ?? "footage.mp4").replace(/[^\w .()-]/g, "_").slice(0, 120);
  const ext = /\.(mp4|mov|mkv|webm|m4v)$/i.exec(name)?.[0].toLowerCase();
  if (!ext) return Response.json({ error: "Upload a video file: MP4, MOV, MKV or WebM" }, { status: 400 });
  const relative = path.join(dirFor(campaignId, "footage"), `${id("src")}${ext}`);
  try {
    await pipeline(Readable.fromWeb(request.body as unknown as NodeStream), createWriteStream(inWorkspace(relative)));
    const footageId = await registerFootage(campaignId, name, relative, query.get("official") !== "0");
    return Response.json({ id: footageId });
  } catch (error) {
    await rm(inWorkspace(relative), { force: true });
    return Response.json({ error: error instanceof Error ? error.message : "The upload failed" }, { status: 400 });
  }
}
