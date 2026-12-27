import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ClipStyle, Word } from "./types";

const run = promisify(execFile);
const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH ?? "ffprobe";
const FONTS = path.join(/*turbopackIgnore: true*/ process.cwd(), "assets", "fonts");

export const OUT_W = 1080;
export const OUT_H = 1920;

async function ffmpeg(args: string[]) {
  try {
    await run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 16 * 1024 * 1024 });
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? "";
    throw new Error(`ffmpeg failed: ${stderr.trim().split("\n").slice(-3).join(" ") || (error as Error).message}`);
  }
}

export async function probeVideo(file: string): Promise<{ seconds: number; width: number; height: number; hasAudio: boolean; codec: string }> {
  const { stdout } = await run(FFPROBE, ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", file]);
  const data = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; side_data_list?: { rotation?: number }[] }[] };
  const video = data.streams?.find((stream) => stream.codec_type === "video");
  if (!video?.width || !video.height) throw new Error("This file has no video track");
  const rotated = Math.abs(video.side_data_list?.find((side) => side.rotation !== undefined)?.rotation ?? 0) % 180 === 90;
  return {
    seconds: Number(data.format?.duration ?? 0),
    width: rotated ? video.height : video.width,
    height: rotated ? video.width : video.height,
    hasAudio: data.streams?.some((stream) => stream.codec_type === "audio") ?? false,
    codec: video.codec_name ?? "",
  };
}

/** Speech-quality mono MP3 in half-hour pieces, each far below the transcription upload limit. */
export async function audioChunks(videoFile: string, seconds: number): Promise<{ dir: string; chunks: { file: string; offset: number }[] }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "clip-audio-"));
  const size = 1800;
  const chunks: { file: string; offset: number }[] = [];
  for (let offset = 0; offset < Math.max(seconds, 1); offset += size) {
    const file = path.join(dir, `part-${chunks.length}.mp3`);
    await ffmpeg(["-ss", String(offset), "-t", String(size), "-i", videoFile, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", file]);
    chunks.push({ file, offset });
  }
  return { dir, chunks };
}

export async function frameAt(videoFile: string, second: number, outFile: string, width = 960) {
  await ffmpeg(["-ss", second.toFixed(2), "-i", videoFile, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "4", outFile]);
}

const assTime = (seconds: number) => {
  const cs = Math.max(0, Math.round(seconds * 100));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(cs / 360000)}:${pad(Math.floor(cs / 6000) % 60)}:${pad(Math.floor(cs / 100) % 60)}.${pad(cs % 100)}`;
};

const assText = (text: string) => text.replace(/[{}\\]/g, "").replace(/\n/g, " ");

/** Short groups read at a glance on a phone. A group ends at a sentence end, a pause, or three words. */
export function captionGroups(words: Word[]): Word[][] {
  const groups: Word[][] = [];
  let group: Word[] = [];
  for (const [index, word] of words.entries()) {
    group.push(word);
    const next = words[index + 1];
    const chars = group.reduce((sum, item) => sum + item.w.length + 1, 0);
    if (!next || group.length >= 3 || chars >= 16 || /[.!?]$/.test(word.w) || next.s - word.e > 0.5) {
      groups.push(group);
      group = [];
    }
  }
  return groups;
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** Word-by-word captions with the spoken word highlighted, plus the hook as a title card at the top. Times are relative to the clip. */
export function buildAss(words: Word[], hook: string, style: ClipStyle): string {
  const y = Math.round(OUT_H * style.captionY);
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${OUT_W}
PlayResY: ${OUT_H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Inter ExtraBold,${style.captionSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,7,2,5,40,40,40,1
Style: Hook,Inter ExtraBold,58,&H00111111,&H00111111,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,3,16,0,8,60,60,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;
  const events: string[] = [];
  const total = words.at(-1)?.e ?? 0;
  if (style.showHook && hook.trim()) {
    // One event per line: an opaque box drawn around a multi-line event leaves gaps between its lines.
    for (const [index, line] of wrap(assText(hook), 26).slice(0, 3).entries()) events.push(`Dialogue: 1,${assTime(0)},${assTime(total + 1)},Hook,,0,0,0,,{\\pos(${OUT_W / 2},${210 + index * 92})}${line}`);
  }
  const groups = captionGroups(words);
  for (const [g, group] of groups.entries()) {
    const groupEnd = Math.min(groups[g + 1]?.[0]?.s ?? Infinity, (group.at(-1)?.e ?? 0) + 0.35);
    for (const [index, word] of group.entries()) {
      const end = group[index + 1]?.s ?? groupEnd;
      if (end <= word.s) continue;
      const text = group.map((item, i) => (i === index ? `{\\c&H00E5FF&}${assText(item.w).toUpperCase()}{\\c&HFFFFFF&}` : assText(item.w).toUpperCase())).join(" ");
      events.push(`Dialogue: 0,${assTime(word.s)},${assTime(end)},Cap,,0,0,0,,{\\pos(${OUT_W / 2},${y})}${text}`);
    }
  }
  return `${head}\n${events.join("\n")}\n`;
}

/** A path as a filter option value: ffmpeg splits filter arguments on these characters. */
const filterPath = (file: string) => file.replace(/\\/g, "/").replace(/([:',[\]])/g, "\\$1");

/** The crop that turns the source frame into 9:16, centred on `cropX` and kept inside the frame. */
export function cropFor(width: number, height: number, cropX: number): string {
  if (width / height > OUT_W / OUT_H) {
    const cropW = Math.floor((height * OUT_W) / OUT_H / 2) * 2;
    const x = Math.max(0, Math.min(width - cropW, Math.round(cropX * width - cropW / 2)));
    return `crop=${cropW}:${height}:${x}:0`;
  }
  const cropH = Math.floor((width * OUT_H) / OUT_W / 2) * 2;
  return `crop=${width}:${cropH}:0:${Math.round((height - cropH) / 2)}`;
}

export interface RenderInput {
  source: string;
  width: number;
  height: number;
  start: number;
  end: number;
  words: Word[];
  hook: string;
  style: ClipStyle;
  outFile: string;
}

export async function renderClip(input: RenderInput) {
  await mkdir(path.dirname(input.outFile), { recursive: true });
  const local = input.words.filter((word) => word.e > input.start && word.s < input.end).map((word) => ({ w: word.w, s: Math.max(0, word.s - input.start), e: Math.min(input.end, word.e) - input.start }));
  const assFile = `${input.outFile}.ass`;
  await writeFile(assFile, buildAss(local, input.hook, input.style));
  const filters = [cropFor(input.width, input.height, input.style.cropX), `scale=${OUT_W}:${OUT_H}:flags=lanczos`, "setsar=1", `ass=${filterPath(assFile)}:fontsdir=${filterPath(FONTS)}`].join(",");
  try {
    await ffmpeg([
      "-ss", input.start.toFixed(3), "-t", (input.end - input.start).toFixed(3), "-i", input.source,
      "-vf", filters, "-r", "30",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart",
      input.outFile,
    ]);
  } finally {
    await rm(assFile, { force: true });
  }
}

/** Three frames a person (or the model) can scan for a caption over a face or a speaker cut off. */
export async function stillsOf(clipFile: string, seconds: number, prefix: string): Promise<string[]> {
  const files: string[] = [];
  for (const [index, at] of [0.12, 0.5, 0.88].entries()) {
    const file = `${prefix}-${index + 1}.jpg`;
    await frameAt(clipFile, seconds * at, file, 540);
    files.push(file);
  }
  return files;
}

/** Any video the editor exports (it writes ProRes in a MOV) becomes the H.264 MP4 every platform takes. */
export async function toMp4(input: string, output: string) {
  await ffmpeg(["-i", input, "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", "-f", "mp4", output]);
}
