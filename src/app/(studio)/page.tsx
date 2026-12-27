import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { Intake } from "@/components/intake";
import { LiveRefresh } from "@/components/live";
import { Page } from "@/components/shell/page";
import { Spinner } from "@/components/ui/spinner";
import { read } from "@/server/store";
import { needsYou } from "@/server/view";

export const metadata = { title: "Home" };

export default function Home() {
  const db = read();
  const running = db.tasks.filter((task) => task.status === "running");
  const needs = needsYou().length;
  return (
    <Page
      title="Home"
      width="2xl"
      center
      actions={
        needs > 0 ? (
          <Link href="/inbox" className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] text-primary-text hover:bg-accent">
            {needs} {needs === 1 ? "needs" : "need"} you
            <ArrowRightIcon aria-hidden className="size-3.5" />
          </Link>
        ) : null
      }
      summary={`${db.campaigns.length} ${db.campaigns.length === 1 ? "campaign" : "campaigns"} · ${db.clips.length} ${db.clips.length === 1 ? "clip" : "clips"}`}
    >
      <LiveRefresh active={running.length > 0} />
      <div>
        <h2 className="text-balance font-medium text-xl tracking-tight">What are we clipping?</h2>
        <p className="mt-1 text-pretty text-muted-foreground text-sm">Hand over a campaign's brief and footage. The factory turns the brief into a checklist, finds the moments, cuts and captions them, and queues each clip for you to watch.</p>
      </div>
      <Intake />
      {running.length > 0 ? (
        <ul aria-label="Running now" className="flex flex-col gap-1.5">
          {running.map((task) => (
            <li key={task.id}>
              <Link href={task.href ?? "/activity"} className="flex min-h-9 items-center gap-2.5 rounded-lg border px-3 py-1.5 text-[13px] hover:bg-accent/40">
                <Spinner className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="shrink-0 font-medium">{task.label}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{task.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </Page>
  );
}
