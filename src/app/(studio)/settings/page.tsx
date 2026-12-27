import { existsSync } from "node:fs";
import path from "node:path";
import { CircleCheckIcon, CircleXIcon } from "lucide-react";
import { Page, Section } from "@/components/shell/page";
import { CONFIG, probe } from "@/server/services";
import { WORKSPACE } from "@/server/store";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const services = await probe();
  const editor = existsSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "editor", "filmcraft_web_bg.wasm"));
  const rows = [...services, { name: "Editor", what: "FilmCraft, the timeline editor that opens from a clip for hand edits", ok: editor, note: editor ? "Installed" : "Not built. Run: bun run build:editor" }];
  const down = rows.filter((row) => !row.ok).length;
  return (
    <Page title="Settings" summary={down === 0 ? "Everything is connected" : `${down} not connected`}>
      <Section title="Connections" hint="Keys are read from the environment when the app starts: OPENROUTER_API_KEY, FIRECRAWL_API_KEY and SCRAPECREATORS_API_KEY.">
        <ul className="overflow-hidden rounded-lg border">
          {rows.map((row) => (
            <li key={row.name} className="flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0">
              {row.ok ? <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success-foreground" /> : <CircleXIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive-foreground" />}
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-sm">{row.name}</span>
                <span className="block text-pretty text-muted-foreground text-xs">{row.what}</span>
              </span>
              <span className={row.ok ? "shrink-0 text-muted-foreground text-xs" : "max-w-56 shrink-0 text-pretty text-right text-destructive-foreground text-xs"}>{row.note}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Workspace" hint="Footage, finished clips and each clip's caption file are kept in this folder, one subfolder per campaign.">
        <p className="overflow-x-auto rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs">{WORKSPACE}</p>
      </Section>
      <Section title="Models" hint="Change with the CLIP_MODEL and TRANSCRIBE_MODEL environment variables.">
        <dl className="overflow-hidden rounded-lg border text-[13px]">
          <div className="flex gap-3 border-b px-3 py-2">
            <dt className="w-40 shrink-0 text-muted-foreground">Editing and checks</dt>
            <dd className="font-mono text-xs">{CONFIG.model}</dd>
          </div>
          <div className="flex gap-3 px-3 py-2">
            <dt className="w-40 shrink-0 text-muted-foreground">Transcription</dt>
            <dd className="font-mono text-xs">{CONFIG.transcribeModel}</dd>
          </div>
        </dl>
      </Section>
    </Page>
  );
}
