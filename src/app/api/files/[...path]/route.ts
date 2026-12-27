import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { inWorkspace } from "@/server/store";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska", ".m4v": "video/mp4", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8" };

/** Serves media out of the workspace with byte ranges, which a <video> element needs in order to seek. */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  const type = TYPES[path.extname(parts.at(-1) ?? "").toLowerCase()];
  if (!type) return new Response("Not found", { status: 404 });
  let file: string;
  let size: number;
  try {
    file = inWorkspace(path.join(...parts));
    size = (await stat(file)).size;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const download = new URL(request.url).searchParams.get("download");
  const headers: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=31536000, immutable" };
  if (download) headers["Content-Disposition"] = `attachment; filename="${download.replace(/[^\w .()-]/g, "_")}"`;
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(createReadStream(file)) as unknown as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}
