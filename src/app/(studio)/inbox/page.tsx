import { CircleAlertIcon, EyeIcon, InboxIcon, SendIcon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { EmptyPane } from "@/components/empty-pane";
import { LiveRefresh } from "@/components/live";
import { Page } from "@/components/shell/page";
import { read } from "@/server/store";
import { type Need, needsYou } from "@/server/view";

export const metadata = { title: "Inbox" };

const ICON = { review: EyeIcon, post: UploadIcon, submit: SendIcon, failed: CircleAlertIcon } as const;
const TONE: Record<Need["kind"], string> = { review: "text-primary-text", post: "text-warning-foreground", submit: "text-info-foreground", failed: "text-destructive-foreground" };

export default function Inbox() {
  const needs = needsYou();
  const working = read().tasks.some((task) => task.status === "running");
  return (
    <Page title="Inbox" summary={needs.length === 0 ? "Nothing needs you" : `${needs.length} ${needs.length === 1 ? "needs" : "need"} you`}>
      <LiveRefresh active={working || needs.some((need) => need.kind === "submit")} every={working ? 2500 : 30_000} />
      {needs.length === 0 ? (
        <EmptyPane icon={InboxIcon} title="Nothing needs you" body={working ? "The factory is working. Clips land here when they are ready to watch." : "Clips to watch, post or submit show up here, each with its one action."} />
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {needs.map((need) => {
            const Icon = ICON[need.kind];
            return (
              <li key={`${need.kind}-${need.key}`} className="border-b last:border-b-0">
                <Link href={need.href} className="flex items-center gap-3 px-3 py-2.5 hover:bg-accent/40">
                  <Icon aria-hidden className={`size-4 shrink-0 ${TONE[need.kind]}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-sm">{need.title}</span>
                    <span className="block text-pretty text-muted-foreground text-xs">{need.body}</span>
                  </span>
                  <span className="inline-flex h-7 shrink-0 items-center rounded-md border px-2.5 font-medium text-xs">{need.action}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
