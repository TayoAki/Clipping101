import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Word } from "./types";

/**
 * The four outside services the studio talks to. Each reads its key from the environment; behind a proxy that
 * injects credentials the placeholder is replaced on the way out.
 */
const env = (name: string, fallback: string) => process.env[name] || fallback;

export const CONFIG = {
  llmBase: env("LLM_BASE_URL", "https://openrouter.ai/api/v1"),
  llmKey: env("OPENROUTER_API_KEY", "proxy-injected"),
  model: env("CLIP_MODEL", "anthropic/claude-opus-5.6"),
  transcribeModel: env("TRANSCRIBE_MODEL", "openai/whisper-1"),
  firecrawlKey: env("FIRECRAWL_API_KEY", "proxy-injected"),
  scrapeCreatorsKey: env("SCRAPECREATORS_API_KEY", "proxy-injected"),
};

async function failure(service: string, response: Response): Promise<never> {
  const body = (await response.text()).slice(0, 300);
  throw new Error(`${service} answered ${response.status}: ${body}`);
}

export type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

/** The first JSON object or array in a model reply, whether or not it is fenced. */
function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = fenced?.[1] ?? text;
  const start = body.search(/[{[]/);
  if (start < 0) throw new Error("The model returned no JSON");
  const open = body[start];
  const end = body.lastIndexOf(open === "{" ? "}" : "]");
  return JSON.parse(body.slice(start, end + 1));
}

export async function chat(system: string, user: string | Part[], maxTokens = 4000): Promise<string> {
  const response = await fetch(`${CONFIG.llmBase}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${CONFIG.llmKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: CONFIG.model,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!response.ok) await failure("The model", response);
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error(`The model returned nothing${data.error?.message ? `: ${data.error.message}` : ""}`);
  return text;
}

/** Asks for JSON and retries once, since one malformed reply should not fail a whole batch. */
export async function chatJson<T>(system: string, user: string | Part[], maxTokens = 4000): Promise<T> {
  const rules = `${system}\n\nReply with one JSON value only: no prose, no code fence.`;
  try {
    return extractJson(await chat(rules, user, maxTokens)) as T;
  } catch (error) {
    if (error instanceof SyntaxError || (error instanceof Error && error.message.includes("no JSON"))) return extractJson(await chat(rules, user, maxTokens)) as T;
    throw error;
  }
}

export async function imagePart(file: string): Promise<Part> {
  const bytes = await readFile(file);
  return { type: "image_url", image_url: { url: `data:image/jpeg;base64,${bytes.toString("base64")}` } };
}

/** One audio file (under the service's 25 MB limit) to words with their times. */
export async function transcribe(audioFile: string): Promise<Word[]> {
  const form = new FormData();
  form.append("file", new Blob([await readFile(audioFile)], { type: "audio/mpeg" }), path.basename(audioFile));
  form.append("model", CONFIG.transcribeModel);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  const response = await fetch(`${CONFIG.llmBase}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${CONFIG.llmKey}` }, body: form });
  if (!response.ok) await failure("Transcription", response);
  const data = (await response.json()) as { text?: string; words?: { word: string; start: number; end: number }[] };
  const words = data.words ?? [];
  // The timed words come without punctuation. When the text splits into the same number of tokens, take the
  // punctuated tokens so sentence ends survive for moment picking and captions.
  const tokens = (data.text ?? "").trim().split(/\s+/);
  const punctuated = tokens.length === words.length;
  return words.map((word, index) => ({ w: punctuated ? (tokens[index] ?? word.word) : word.word, s: word.start, e: word.end }));
}

export async function scrapePage(url: string): Promise<string> {
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { Authorization: `Bearer ${CONFIG.firecrawlKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
  });
  if (!response.ok) await failure("Page reading", response);
  const data = (await response.json()) as { data?: { markdown?: string } };
  return data.data?.markdown ?? "";
}

export interface FoundVideo {
  url: string;
  desc: string;
  views: number;
  seconds: number;
  author: string;
}

export async function searchTikTok(query: string): Promise<FoundVideo[]> {
  const response = await fetch(`https://api.scrapecreators.com/v1/tiktok/search/keyword?query=${encodeURIComponent(query)}`, { headers: { "x-api-key": CONFIG.scrapeCreatorsKey } });
  if (!response.ok) await failure("TikTok search", response);
  const data = (await response.json()) as {
    search_item_list?: { aweme_info?: { desc?: string; share_url?: string; statistics?: { play_count?: number }; video?: { duration?: number }; author?: { unique_id?: string } } }[];
  };
  return (data.search_item_list ?? []).flatMap(({ aweme_info: item }) => {
    if (!item) return [];
    const author = item.author?.unique_id ?? "";
    return [{ url: (item.share_url ?? "").split("?")[0] ?? "", desc: item.desc ?? "", views: item.statistics?.play_count ?? 0, seconds: Math.round((item.video?.duration ?? 0) / 1000), author }];
  });
}

/** A cheap reachability check per service for the Settings page. It spends no credits. */
export async function probe(): Promise<{ name: string; what: string; ok: boolean; note: string }[]> {
  const check = async (name: string, what: string, run: () => Promise<Response>) => {
    try {
      const response = await run();
      return { name, what, ok: response.ok, note: response.ok ? "Connected" : `Answered ${response.status}` };
    } catch (error) {
      return { name, what, ok: false, note: error instanceof Error ? error.message : "Unreachable" };
    }
  };
  const signal = () => AbortSignal.timeout(10_000);
  return Promise.all([
    check("OpenRouter", `Picks moments, checks rules and writes copy with ${CONFIG.model}; transcribes with ${CONFIG.transcribeModel}`, () => fetch(`${CONFIG.llmBase}/key`, { headers: { Authorization: `Bearer ${CONFIG.llmKey}` }, signal: signal() })),
    check("Firecrawl", "Reads a campaign page from its link", () => fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${CONFIG.firecrawlKey}` }, signal: signal() })),
    check("ScrapeCreators", "Finds the creator's best-performing clips on TikTok", () => fetch("https://api.scrapecreators.com/v1/credit-balance", { headers: { "x-api-key": CONFIG.scrapeCreatorsKey }, signal: signal() })),
  ]);
}
