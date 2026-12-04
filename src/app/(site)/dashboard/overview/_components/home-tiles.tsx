"use client";

import Link from "next/link";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { useWindow } from "@/components/console/window-picker";
import { useAuth } from "@/providers/auth-provider";
import { useCommerceSummary } from "@/hooks/use-commerce-summary";
import { useAnalyticsInsights } from "@/hooks/use-analytics-insights";
import { useCreditsBalance } from "@/hooks/use-credits";
import { useHomeWork } from "@/hooks/use-home-work";
import { formatStoreMoney } from "@/lib/home-overview";

const LINK = "underline-offset-2 hover:underline";

/**
 * The four Home tiles: Sales (split into ads, posts and store, each linking to its results), Leads, Site visits, Peaks used.
 * Every tile is a real read. A number nothing can supply says why on the tile (rule E2); it is never a 0.
 *  - Sales: the store's own orders (commerce summary, its own window). Ads and posts sales have no cross-pillar endpoint yet.
 *  - Leads: leads Peakhour captured in the page window (/v1/home/work).
 *  - Site visits: GA4 sessions for the period GA4 reports (its own window, said on the tile), with its week-over-week change.
 *  - Peaks used: this month's Peaks used and left (the Peaks wallet window).
 */
export function HomeTiles() {
  const w = useWindow();
  const { user } = useAuth();
  const locale = user?.preferences?.numberFormat || undefined;
  const commerce = useCommerceSummary();
  const workDays = Math.min(Math.max(w.days, 1), 90);
  const work = useHomeWork(workDays);
  const ga = useAnalyticsInsights();
  const credits = useCreditsBalance();
  const nf = (n: number) => n.toLocaleString(locale);

  // Sales ----------------------------------------------------
  const store = commerce.data;
  const currency = store?.store.currency ?? null;
  const gmv = store && store.ordersConnected && !store.orderDerived.switchingOn && currency ? store.orderDerived : null;
  const salesNa = commerce.isError ? "Couldn't read store sales" : !store ? undefined : gmv ? undefined : "Store orders are not readable yet";
  const salesSplit = (
    <>
      <span>
        {gmv && currency ? `Store ${formatStoreMoney(gmv.gmvMinor, currency, locale)} (${nf(gmv.orderCount)} orders, last ${gmv.windowDays} days)` : "Store: not counted"}
      </span>
      {" · "}
      <Link href="/dashboard/growth/working" className={LINK}>
        Ads: not counted yet
      </Link>
      {" · "}
      <Link href="/dashboard/content/results" className={LINK}>
        Posts: not counted yet
      </Link>
      {" · "}
      <Link href="/dashboard/commerce" className={LINK}>
        Store
      </Link>
    </>
  );

  // Leads ----------------------------------------------------
  const leads = work.data?.totals.leads_captured;
  const leadsNa = work.isError ? "Couldn't read leads" : undefined;

  // Site visits ----------------------------------------------
  const g = ga.data;
  const visitsNa = ga.isError ? "Couldn't read site visits" : g && !g.connected ? "Connect Google Analytics to see visits" : g && g.pending ? "Google Analytics is still reading your site" : g && !g.funnel ? "No visits reported yet" : undefined;
  const sessions = g?.digest?.trend.sessions;

  // Peaks used -----------------------------------------------
  const c = credits.data;
  const peaksNa = credits.isError ? "Couldn't read Peaks" : undefined;

  return (
    <TileGrid>
      <Tile
        label="Sales"
        value={gmv && currency ? formatStoreMoney(gmv.gmvMinor, currency, locale) : undefined}
        na={commerce.isPending ? "Reading…" : salesNa}
        source={salesSplit}
      />
      <Tile
        label="Leads"
        value={leads !== undefined ? nf(leads) : undefined}
        na={work.isPending ? "Reading…" : leadsNa}
        // A custom range is not passed on: the feed counts back from today, up to 90 days, and the tile says so.
        source={`captured by Peakhour · ${w.window === "custom" ? `last ${workDays} days` : w.label}`}
        href="/dashboard/leads"
      />
      <Tile
        label="Site visits"
        value={g?.funnel ? nf(g.funnel.sessions) : undefined}
        na={ga.isPending ? "Reading…" : visitsNa}
        delta={sessions && g?.digest?.hasComparison ? deltaOf(sessions.now, sessions.prev, { vs: "vs the week before" }) : undefined}
        source={g?.funnel ? `Google Analytics · ${g.period ?? "its own period"}` : undefined}
        href="/dashboard/website/traffic"
      />
      <Tile
        label="Peaks used"
        value={c ? (c.unlimited ? "Unlimited" : nf(c.used)) : undefined}
        unit={c && !c.unlimited ? "Peaks" : undefined}
        na={credits.isPending ? "Reading…" : peaksNa}
        delta={c && !c.unlimited ? { value: `${nf(Math.max(c.remaining, 0))} left this month`, tone: "flat", srWord: "" } : undefined}
        source={c && !c.unlimited ? `used since ${c.windowStartAt ? new Date(c.windowStartAt).toLocaleDateString(locale, { day: "numeric", month: "short" }) : "the month began"}` : undefined}
        href="/dashboard/peaks"
      />
    </TileGrid>
  );
}
