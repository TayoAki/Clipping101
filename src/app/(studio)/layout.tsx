import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { SIDEBAR_COOKIE } from "@/components/shell/nav";
import { ToastProvider } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { needsYou } from "@/server/view";

export const dynamic = "force-dynamic";

export default async function StudioLayout({ children }: { children: ReactNode }) {
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "collapsed";
  return (
    <TooltipProvider>
      <AppShell inbox={needsYou().length} defaultCollapsed={collapsed}>
        <ToastProvider>{children}</ToastProvider>
      </AppShell>
    </TooltipProvider>
  );
}
