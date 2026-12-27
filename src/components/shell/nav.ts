import { ActivityIcon, ChartNoAxesColumnIcon, ClapperboardIcon, HouseIcon, InboxIcon, type LucideIcon, MegaphoneIcon, SlidersHorizontalIcon } from "lucide-react";

/** The layout reads this cookie, so the server renders the rail in the state the person left it. */
export const SIDEBAR_COOKIE = "sidebar_state";

/** The id of every page's <main>, where the shell's skip link jumps. */
export const CONTENT_ID = "content";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: "inbox";
}

export interface NavGroup {
  label: string;
  items: readonly NavItem[];
}

export const NAV: readonly NavGroup[] = [
  {
    label: "Work",
    items: [
      { href: "/", label: "Home", icon: HouseIcon },
      { href: "/inbox", label: "Inbox", icon: InboxIcon, badge: "inbox" },
      { href: "/clips", label: "Clips", icon: ClapperboardIcon },
      { href: "/activity", label: "Activity", icon: ActivityIcon },
    ],
  },
  { label: "Insight", items: [{ href: "/results", label: "Results", icon: ChartNoAxesColumnIcon }] },
  {
    label: "Configure",
    items: [
      { href: "/campaigns", label: "Campaigns", icon: MegaphoneIcon },
      { href: "/settings", label: "Settings", icon: SlidersHorizontalIcon },
    ],
  },
];

const covers = (href: string, pathname: string) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

/** The longest href that covers the path, so /clips/<id> lights Clips. The editor belongs to Clips too. */
export const activeHref = (pathname: string): string | null => {
  if (pathname.startsWith("/editor")) return "/clips";
  return NAV.flatMap((group) => group.items)
    .map((item) => item.href)
    .filter((href) => covers(href, pathname))
    .reduce<string | null>((best, href) => (best === null || href.length > best.length ? href : best), null);
};
