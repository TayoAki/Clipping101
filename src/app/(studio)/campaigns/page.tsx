import { MegaphoneIcon } from "lucide-react";
import Link from "next/link";
import { EmptyPane } from "@/components/empty-pane";
import { Page } from "@/components/shell/page";
import { Known } from "@/components/stage";
import { read } from "@/server/store";
import { count, money } from "@/server/view";

export const metadata = { title: "Campaigns" };

export default function Campaigns() {
  const db = read();
  const campaigns = [...db.campaigns].sort((a, b) => b.score - a.score);
  const cell = "px-3 py-2.5 text-right tabular-nums";
  return (
    <Page title="Campaigns" width="5xl" summary={campaigns.length === 0 ? "No campaigns" : `${campaigns.length} compared, best fit first`}>
      {campaigns.length === 0 ? (
        <EmptyPane icon={MegaphoneIcon} title="No campaigns yet" body="Paste a campaign's brief on Home. Add a few to compare them before you join one." action={<Link href="/" className="inline-flex h-8 items-center rounded-lg border px-3 font-medium text-sm hover:bg-accent/50">Go to Home</Link>} />
      ) : (
        <>
          <p className="text-pretty text-muted-foreground text-sm">
            Do not pick by rate alone. A campaign is scored on its rate, how much budget is left, the most one clip can earn, the views a clip needs before it pays, and whether the footage is people talking. Anything the brief does not say reads Unknown; open the campaign and check it yourself.
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[44rem] text-[13px]">
              <thead>
                <tr className="border-b text-muted-foreground text-xs">
                  <th className="px-3 py-2 text-left font-normal">Campaign</th>
                  <th className="px-3 py-2 text-right font-normal">Fit</th>
                  <th className="px-3 py-2 text-right font-normal">Per 1,000 views</th>
                  <th className="px-3 py-2 text-right font-normal">Budget spent</th>
                  <th className="px-3 py-2 text-right font-normal">Cap per clip</th>
                  <th className="px-3 py-2 text-right font-normal">Minimum views</th>
                  <th className="px-3 py-2 text-right font-normal">Clips</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((campaign) => (
                  <tr key={campaign.id} className="border-b last:border-b-0 hover:bg-accent/40">
                    <td className="px-3 py-2.5">
                      <Link href={`/campaigns/${campaign.id}`} className="font-medium underline-offset-4 hover:underline">
                        {campaign.name}
                      </Link>
                      <span className="block text-pretty text-muted-foreground text-xs">
                        {campaign.joined ? "Joined · " : ""}
                        {campaign.verdict}
                      </span>
                    </td>
                    <td className={`${cell} font-medium`}>{campaign.score}</td>
                    <td className={cell}>
                      <Known value={money(campaign.pay.ratePer1k)} />
                    </td>
                    <td className={cell}>
                      <Known value={campaign.pay.budgetUsedPct === null ? "Unknown" : `${Math.round(campaign.pay.budgetUsedPct)}%`} />
                    </td>
                    <td className={cell}>
                      <Known value={money(campaign.pay.capPerClip, 0)} />
                    </td>
                    <td className={cell}>
                      <Known value={count(campaign.pay.minViews)} />
                    </td>
                    <td className={cell}>{db.clips.filter((clip) => clip.campaignId === campaign.id).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Page>
  );
}
