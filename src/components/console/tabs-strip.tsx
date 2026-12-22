"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export interface TabItem {
  key: string;
  label: string;
  /** Sub-route tab: a link. Omit to keep the tab in `?tab=`. */
  href?: string;
  count?: number | string;
  /** Optional leading icon (a channel logo), drawn before the label. Decorative: the label says the name. */
  icon?: React.ReactNode;
}

/** Which tab is active: an href tab whose path is the longest prefix of `pathname`, else the `?tab=` value, else the first tab. Exported for tests. */
export function activeTabKey(tabs: TabItem[], pathname: string, tabParam: string | null): string | undefined {
  const hrefTabs = tabs.filter((t) => t.href);
  if (hrefTabs.length) {
    let best: TabItem | undefined;
    for (const t of hrefTabs) {
      const h = t.href!.split("?")[0];
      if ((pathname === h || pathname.startsWith(h + "/")) && (!best || h.length > best.href!.split("?")[0].length)) best = t;
    }
    if (best) return best.key;
  }
  if (tabParam && tabs.some((t) => t.key === tabParam)) return tabParam;
  return tabs[0]?.key;
}

/**
 * ONE tab strip under the page title, kept in the address: tabs with `href` are sub-routes, the rest live in `?tab=`.
 * Sticky at the top of the dashboard's scroll area. Once it sticks (an IntersectionObserver sentinel, no scroll maths) it shows `pinnedTitle` on
 * the left and a shadow. Sub-pages of a pillar belong in the sidebar, not here (rule E7).
 * Example: `<TabsStrip pinnedTitle="Campaigns" tabs={[{key:"list",label:"Campaigns"},{key:"audiences",label:"Audiences"}]} />`
 */
export function TabsStrip({ tabs, pinnedTitle, label = "Page sections", className, activeKey }: { tabs: TabItem[]; pinnedTitle?: string; label?: string; className?: string; activeKey?: string }) {
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const router = useRouter();
  const sentinel = React.useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = React.useState(false);
  // a page that resolves an older `?tab=` name itself passes the answer, so the strip never draws the old name's tab for a frame
  const active = activeKey && tabs.some((t) => t.key === activeKey) ? activeKey : activeTabKey(tabs, pathname, params?.get("tab") ?? null);

  React.useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const root = el.closest<HTMLElement>("[data-slot='dashboard-scroll']");
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 1), { root, threshold: [1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const select = (key: string) => {
    const p = new URLSearchParams(params?.toString() ?? "");
    if (key === tabs[0]?.key) p.delete("tab");
    else p.set("tab", key);
    const q = p.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const tabCls = (on: boolean) => cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring", on ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground");

  return (
    <>
      <div ref={sentinel} aria-hidden data-slot="tabs-sentinel" className="h-px" />
      <nav aria-label={label} data-slot="tabs-strip" data-stuck={stuck || undefined} className={cn("sticky top-0 z-10 flex items-center gap-2 border-b bg-background", stuck && "shadow-sm", className)}>
        {stuck && pinnedTitle ? <span className="hidden shrink-0 pl-1 font-display text-sm font-semibold sm:inline" data-slot="pinned-title">{pinnedTitle}</span> : null}
        <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
          {tabs.map((t) => {
            const on = t.key === active;
            const inner = (
              <>
                {t.icon ? <span aria-hidden className="mr-1.5 inline-flex align-middle">{t.icon}</span> : null}
                {t.label}
                {t.count !== undefined && <span className="ml-1 rounded-full bg-muted px-1.5 text-micro">{t.count}</span>}
              </>
            );
            return t.href ? (
              <Link key={t.key} href={t.href} aria-current={on ? "page" : undefined} className={tabCls(on)}>{inner}</Link>
            ) : (
              <button key={t.key} type="button" aria-current={on ? "page" : undefined} onClick={() => select(t.key)} className={tabCls(on)}>{inner}</button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
