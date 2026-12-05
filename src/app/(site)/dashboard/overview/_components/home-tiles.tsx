"use client";

import Link from "next/link";
import { Tile, TileGrid, deltaOf } from "@/components/console/tile";
import { useWindow } from "@/components/console/window-picker";
import { useAuth } from "@/providers/auth-provider";
import { useAnalyticsInsights } from "@/hooks/use-analytics-insights";
import { useCreditsBalance } from "@/hooks/use-credits";
import { useHomeTiles } from "@/hooks/use-home-tiles";
import { formatStoreMoney } from "@/lib/home-overview";

const LINK = "underline-offset-2 hover:underline";

/**
 * The four Home tiles: Sales (split into store, ads and posts, each linking to its results), Leads, Site visits, Peaks used.
 * Every tile is a real read. A number nothing can supply says why on the tile (rule E2); it is never a 0.
 *  - Sales and Leads: GET /v1/home/tiles, for the page window with the window before it (the delta). Store is every sold order; Ads is
 *    the part Peakhour's order verdicts credited to a paid campaign (it says how far verdicts reach); Posts has no source and says so.
 *  - Site visits: GA4 sessions for the period GA4 reports (its own window, said on the tile), with its week-over-week change.
 *  - Peaks used: this month's Peaks used and left (the Peaks wallet window).
 */
export function HomeTiles() {
  const w = useWindow();
  const { user } = useAuth();
  const locale = user?.preferences?.numberFormat || undefined;
  const workDays = Math.min(Math.max(w.days, 1), 90);
  const tiles = useHomeTiles(workDays);
  const ga = useAnalyticsInsights();
  const credits = useCreditsBalance();
  const nf = (n: number) => n.toLocaleString(locale);

  // Sales ----------------------------------------------------
  const t = tiles.data;
  const currency = t?.currency ?? null;
  const store = t?.sales.store;
  const ads = t?.sales.ads;
  const posts = t?.sales.posts;
  const money = (minor: number) => (currency ? formatStoreMoney(minor, currency, locale) : String(minor));
  const salesNa = tiles.isError ? "Couldn't read sales" : store && store.now === null ? (store.reason ?? "Store sales are not readable yet") : undefined;
  const vsPrior = w.compareLabel || undefined;
  const salesDelta = w.compare && store?.now && store.prev ? deltaOf(store.now.valueMinor, store.prev.valueMinor, { vs: vsPrior }) : undefined;
  // Ads is Growth's own figure (whole business-clock days ending yesterday, in the plan's currency): say which day it runs to, and in which currency.
  const adsLast = ads?.window?.to ? new Date(Date.parse(`${ads.window.to}T00:00:00Z`) - 86_400_000) : ads ? new Date(ads.decidedThrough) : null;
  const decided = adsLast ? adsLast.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: ads?.window?.to ? "UTC" : undefined }) : "";
  const adsMoney = (minor: number) => (ads?.currency || currency ? formatStoreMoney(minor, ads?.currency || currency!, locale) : String(minor));
  const salesSplit = (
    <>
      <span>{store?.now ? `Store ${money(store.now.valueMinor)} (${nf(store.now.orders)} orders)` : "Store: not counted"}</span>
      {" · "}
      <Link href="/dashboard/growth/working" className={LINK}>
        {ads?.now ? `Ads ${adsMoney(ads.now.valueMinor)}${ads.atLeast ? " or more" : ""} (orders to ${decided})` : `Ads: not available yet${ads?.reason ? `. ${ads.reason}` : ""}`}
      </Link>
      {" · "}
      <Link href="/dashboard/content/results" className={LINK}>
        {posts?.now ? `Posts ${money(posts.now.valueMinor)}` : `Posts: not available yet${posts?.reason ? `. ${posts.reason}` : ""}`}
      </Link>
      {" · "}
      <Link href="/dashboard/commerce" className={LINK}>
        Store
      </Link>
    </>
  );

  // Leads ----------------------------------------------------
  const leads = t?.leads.now;
  const leadsNa = tiles.isError ? "Couldn't read leads" : undefined;
  const leadsDelta = w.compare && t ? deltaOf(t.leads.now, t.leads.prev, { vs: vsPrior }) : undefined;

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
        value={store?.now ? money(store.now.valueMinor) : undefined}
        na={tiles.isPending ? "Reading…" : salesNa}
        delta={salesDelta}
        source={salesSplit}
      />
      <Tile
        label="Leads"
        value={leads !== undefined ? nf(leads) : undefined}
        na={tiles.isPending ? "Reading…" : leadsNa}
        delta={leadsDelta}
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
