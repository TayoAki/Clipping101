import { ActivityIcon, CircleCheckIcon, CircleXIcon } from "lucide-react";
import Link from "next/link";
import { EmptyPane } from "@/components/empty-pane";
import { LiveRefresh } from "@/components/live";
import { Page } from "@/components/shell/page";
import { Spinner } from "@/components/ui/spinner";
import { read } from "@/server/store";

export const metadata = { title: "Activity" };

export default function Activity() {
  const tasks = [...read().tasks].reverse();
  const running = tasks.filter((task) => task.status === "running").length;
  return (
    <Page title="Activity" summary={tasks.length === 0 ? "Nothing has run" : `${running} running · last ${tasks.length} runs`}>
      <LiveRefresh active={running > 0} />
      {tasks.length === 0 ? (
        <EmptyPane icon={ActivityIcon} title="Nothing has run yet" body="Every factory run shows here with what it is doing, and its error if it stops." />
      ) : (
        <ul className="overflow-hidden rounded-lg border">
          {tasks.map((task) => (
            <li key={task.id} className="border-b last:border-b-0">
              <Link href={task.href ?? "/activity"} className="flex items-start gap-3 px-3 py-2.5 hover:bg-accent/40">
                {task.status === "running" ? <Spinner className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : task.status === "done" ? <CircleCheckIcon aria-label="Done" className="mt-0.5 size-4 shrink-0 text-success-foreground" /> : <CircleXIcon aria-label="Failed" className="mt-0.5 size-4 shrink-0 text-destructive-foreground" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-sm">{task.label}</span>
                  <span className={task.status === "failed" ? "block text-pretty text-destructive-foreground text-xs" : "block text-pretty text-muted-foreground text-xs"}>{task.status === "failed" ? task.error : task.detail}</span>
                </span>
                <time dateTime={task.at} className="shrink-0 text-muted-foreground text-xs tabular-nums">
                  {new Date(task.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
