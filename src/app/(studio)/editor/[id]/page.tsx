import { existsSync } from "node:fs";
import path from "node:path";
import { FilmIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EditorHost } from "@/components/editor-host";
import { EmptyPane } from "@/components/empty-pane";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { read } from "@/server/store";

export const metadata = { title: "Editor" };

export default async function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const clip = read().clips.find((row) => row.id === id);
  if (!clip) notFound();
  const installed = existsSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "editor", "filmcraft_web_bg.wasm"));
  const back = (
    <Button variant="outline" size="sm" render={<Link href={`/clips/${clip.id}`} />}>
      Back to the clip
    </Button>
  );
  return (
    <Page title="Editor" parent={{ href: `/clips/${clip.id}`, label: `Clip ${clip.n}` }} bleed actions={back} summary="Hand edits made here replace the clip when you export and save">
      {!installed ? (
        <EmptyPane icon={FilmIcon} title="The editor is not installed" body="Build it once by running bun run build:editor in the project folder. It needs Rust and takes around half an hour the first time. Everything else works without it." />
      ) : !clip.file ? (
        <EmptyPane icon={FilmIcon} title="This clip is not cut yet" body="Cut the clip first, then open it here for hand edits." action={back} />
      ) : (
        <div className="flex h-[calc(100dvh-5.25rem)] min-h-96 flex-col">
          <EditorHost clipId={clip.id} clipName={`clip-${clip.n}.mp4`} fileUrl={`/api/files/${clip.file}?v=${clip.version}`} />
        </div>
      )}
    </Page>
  );
}
