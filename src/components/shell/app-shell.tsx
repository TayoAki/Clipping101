"use client";

import { MenuIcon, MoonIcon, PanelLeftIcon, SunIcon } from "lucide-react";
import { LayoutGroup, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { createContext, type ReactElement, type ReactNode, use, useEffect, useState } from "react";
import { LogoTile } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { activeHref, CONTENT_ID, NAV, SIDEBAR_COOKIE } from "./nav";
import { NAV_MARK, navItemTone } from "./nav-item";

const spring = { type: "spring", stiffness: 500, damping: 40 } as const;

const Shell = createContext<{ openNav: () => void } | null>(null);

export function NavButton() {
  const shell = use(Shell);
  return (
    <Button aria-label="Open navigation" className="md:hidden" onClick={() => shell?.openNav()} size="icon-sm" variant="ghost">
      <MenuIcon />
    </Button>
  );
}

function RailTip({ collapsed, label, children }: { collapsed: boolean; label: ReactNode; children: ReactElement }) {
  return (
    <Tooltip disabled={!collapsed}>
      <TooltipTrigger render={children} />
      <TooltipPopup side="right" sideOffset={8}>
        {label}
      </TooltipPopup>
    </Tooltip>
  );
}

function ThemeButton({ collapsed }: { collapsed: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-2 overflow-hidden rounded-md px-2.5 text-left text-[13px] text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {dark ? <SunIcon aria-hidden className="size-4 shrink-0" /> : <MoonIcon aria-hidden className="size-4 shrink-0" />}
      <span className={cn("min-w-0 flex-1 truncate transition-opacity duration-150", collapsed && "opacity-0")}>{dark ? "Light mode" : "Dark mode"}</span>
    </button>
  );
}

function Sidebar({ inbox, collapsed, onToggle, onNavigate }: { inbox: number; collapsed: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const active = activeHref(usePathname());
  const fade = cn("transition-opacity duration-150", collapsed && "pointer-events-none opacity-0");
  return (
    <div className="flex h-full min-h-0 flex-col whitespace-nowrap text-sm">
      <div className="flex h-11 shrink-0 items-start border-b px-1.5 pt-1.5">
        <Link href="/" onClick={onNavigate} className="flex h-8 min-w-0 items-center gap-2 rounded-md px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <LogoTile />
          <span className={cn("min-w-0 truncate font-medium", fade)}>Clip Factory</span>
        </Link>
      </div>
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden px-1.5 py-2 [scrollbar-width:thin]">
        {NAV.map((group) => (
          <div key={group.label} className="flex flex-col gap-px">
            <div className="relative flex h-6 items-center px-2.5">
              <span className={cn("text-muted-foreground text-xs", fade)}>{group.label}</span>
              {collapsed ? <span aria-hidden className="absolute inset-x-3 top-1/2 h-px bg-border" /> : null}
            </div>
            {group.items.map(({ href, label, icon: Icon, badge }) => {
              const on = active === href;
              const count = badge === "inbox" ? inbox : 0;
              return (
                <RailTip key={href} collapsed={collapsed} label={<span className="tabular-nums">{count > 0 ? `${label} · ${count}` : label}</span>}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={on ? "page" : undefined}
                    aria-label={count > 0 ? `${label}, ${count} need you` : label}
                    className={cn("relative flex h-7 items-center gap-2 overflow-hidden rounded-md px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", navItemTone(on))}
                  >
                    {on ? <motion.span layoutId="sidebar-active" transition={spring} className={NAV_MARK} /> : null}
                    <Icon aria-hidden className="size-4 shrink-0" />
                    <span className={cn("min-w-0 flex-1 truncate", fade)}>{label}</span>
                    {count > 0 ? collapsed ? <span aria-hidden className="absolute top-1.5 left-6 size-1.5 rounded-full bg-primary ring-2 ring-background" /> : <span className="font-medium text-primary-text text-xs tabular-nums">{count}</span> : null}
                  </Link>
                </RailTip>
              );
            })}
          </div>
        ))}
      </nav>
      {onToggle && collapsed ? (
        <div className="flex h-10 shrink-0 items-center justify-center border-t">
          <RailTip collapsed label="Expand">
            <Button aria-label="Expand sidebar" aria-expanded={false} onClick={onToggle} size="icon-sm" variant="ghost">
              <PanelLeftIcon />
            </Button>
          </RailTip>
        </div>
      ) : null}
      <div className="flex h-10 shrink-0 items-center gap-1 border-t px-1.5">
        <ThemeButton collapsed={collapsed} />
        {onToggle && !collapsed ? (
          <Button aria-label="Collapse sidebar" aria-expanded onClick={onToggle} size="icon-sm" variant="ghost">
            <PanelLeftIcon />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

const typing = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function AppShell({ inbox, defaultCollapsed, children }: { inbox: number; defaultCollapsed: boolean; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? "collapsed" : "expanded"}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [collapsed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      setCollapsed((c) => !c);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <Shell value={{ openNav: () => setNavOpen(true) }}>
        <a href={`#${CONTENT_ID}`} className="fixed top-2 left-2 z-50 -translate-y-16 rounded-md bg-background px-3 py-1.5 font-medium text-[13px] shadow-xs/5 ring-2 ring-ring transition-transform focus-visible:translate-y-0 motion-reduce:transition-none">
          Skip to content
        </a>
        <div className="flex min-h-dvh w-full bg-background">
          <LayoutGroup id="sidebar">
            <motion.aside aria-label="Sidebar" animate={{ width: collapsed ? 48 : 232 }} initial={false} transition={spring} className="sticky top-0 hidden h-dvh shrink-0 self-start overflow-hidden border-e md:block">
              <Sidebar inbox={inbox} collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
            </motion.aside>
          </LayoutGroup>
          <Sheet open={navOpen} onOpenChange={setNavOpen}>
            <SheetPopup side="left" className="w-64 max-w-[85%] md:hidden">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <LayoutGroup id="sidebar-sheet">
                <div className="h-full">
                  <Sidebar inbox={inbox} collapsed={false} onNavigate={() => setNavOpen(false)} />
                </div>
              </LayoutGroup>
            </SheetPopup>
          </Sheet>
          <div className="flex min-w-0 flex-1 flex-col">{children}</div>
        </div>
      </Shell>
    </MotionConfig>
  );
}

export function SidebarHint() {
  return (
    <span className="hidden items-center gap-1 md:flex">
      <Kbd>[</Kbd>
      sidebar
    </span>
  );
}
