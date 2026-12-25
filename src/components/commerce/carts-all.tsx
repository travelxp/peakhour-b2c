"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { windowWords } from "@/lib/api/commerce-console";
import type { ConsoleWindow } from "@/components/console/window";
import type { useAllCarts } from "@/hooks/use-carts-all";
import { useBusinessZoneState } from "@/providers/business-zone-provider";
import { useAuth } from "@/providers/auth-provider";
import { useLocale } from "@/hooks/use-locale";
import { ApiError } from "@/lib/api";
import { moneyMinor } from "@/lib/wa-marketing";
import { CHANNEL_CHIPS, FILTER_LABELS, cartTimeOptions, cartsErrorWords, chipCounts, itemsWords, statusWords, type AllCartRow, type CartChannel, type CartFilter, type CartShopper, type ListedPage } from "@/lib/carts-all";

/**
 * Commerce › Abandoned carts: the list of every abandoned checkout (owner approved 2026-12-24). Shopify's are read live; WooCommerce's are not recorded yet and Amazon shares none.
 * ★No export and no bulk copy: one detail at a time.
 */
export function AllCartsCard({ q, window: w }: { q: ReturnType<typeof useAllCarts>; window: Pick<ConsoleWindow, "window" | "days" | "from" | "to"> }) {
  const [picked, setChannel] = useState<CartChannel | null>(null);
  // a business with a WooCommerce store and no Shopify one opens on WooCommerce
  const first = q.data?.pages[0];
  const channel: CartChannel = picked ?? (first?.support === "no_store" && first.platforms?.includes("woocommerce") ? "woocommerce" : "shopify");
  const listed = channel === "shopify" && !!q.data?.pages.some((p) => p.support === "listed");
  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" data-all-carts>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[0.9375rem] font-semibold">Abandoned carts</h2>
        {listed && <span className="text-micro text-muted-foreground">{windowWords(w)} · newest first</span>}
      </div>
      <div role="group" aria-label="Sales channel">
        <Toolbar chips={CHANNEL_CHIPS} value={channel} onChange={(k) => setChannel(k as CartChannel)} />
      </div>
      {channel === "woocommerce" ? (
        <EmptyState title="WooCommerce carts aren't recorded yet" text="Carts left on your WooCommerce store are not listed here." />
      ) : channel === "amazon" ? (
        <EmptyState title="Amazon doesn't share abandoned carts" text="Amazon keeps carts and shopper contact details to itself, so there is nothing to list or remind here." />
      ) : (
        <ShopifyCarts q={q} />
      )}
    </section>
  );
}

function ShopifyCarts({ q }: { q: ReturnType<typeof useAllCarts> }) {
  const [filter, setFilter] = useState<CartFilter>("all");
  const { formatNumber, formatDate, formatDateTime } = useLocale();
  const saved = useAuth().user?.preferences?.dateFormat;
  const businessZone = useBusinessZoneState()?.zone ?? null;
  // ★THE PERSON'S SAVED DATE FORMAT, where they chose one
  const at = (iso: string) => (saved ? formatDateTime(iso) : formatDate(iso, cartTimeOptions(iso, new Date(), businessZone)));
  if (q.isPending) return <LoadingState shape="list" label="Loading your carts" />;
  if (!q.data) {
    const api = q.error instanceof ApiError ? q.error : null;
    const said = cartsErrorWords(api?.code);
    return <ErrorState what="your abandoned carts" reason={said.reason} onRetry={said.retry ? () => void q.refetch() : undefined} />;
  }
  const pages = q.data.pages.filter((p): p is ListedPage => p.support === "listed");
  if (pages.length === 0) return <EmptyState title="No Shopify store is connected" text="Connect a Shopify store to list its abandoned carts." />;
  const rows = pages.flatMap((p) => p.rows);
  const shown = filter === "all" ? rows : rows.filter((r) => r.group === filter);
  const counts = chipCounts(rows, !q.hasNextPage);
  const withheld = pages.some((p) => p.contactsWithheld);
  const full = pages[0]!.contact === "full";
  const zone = pages[0]!.zone;
  const now = new Date();
  const refreshSaid = cartsErrorWords(q.error instanceof ApiError ? q.error.code : undefined);
  const empty = q.hasNextPage
    ? `None among the ${formatNumber(rows.length)} newest checkouts. Show more to look further back.`
    : filter === "all"
      ? "No checkout was left in this period."
      : "No checkout in this period matches.";
  return (
    <div className="flex flex-col gap-2.5">
      {q.isRefetchError && (
        <p role="alert" className="text-sm text-destructive">
          This list could not be refreshed, so it may be out of date. {refreshSaid.reason}
          {refreshSaid.retry && <>{" "}<button type="button" className="underline" onClick={() => void q.refetch()}>Try again</button></>}
        </p>
      )}
      {withheld && <p role="status" className="text-sm">We couldn&apos;t check who asked to have their details deleted, so contact details are hidden. Reload the page to try again.</p>}
      <div role="group" aria-label="What happened">
        <Toolbar chips={FILTER_LABELS.map((f) => ({ ...f, ...(counts ? { count: formatNumber(counts[f.key]) } : {}) }))} value={filter} onChange={(k) => setFilter(k as CartFilter)} />
      </div>
      <BreakdownTable
        caption="Abandoned carts"
        rowKey={(r: AllCartRow) => r.id}
        rows={shown}
        empty={<p className="text-sm text-muted-foreground">{empty}</p>}
        columns={[
          { key: "shopper", header: "Shopper", render: (r: AllCartRow) => <Shopper s={r.shopper} /> },
          { key: "cart", header: "Cart", render: (r: AllCartRow) => itemsWords(r) },
          { key: "value", header: "Value", numeric: true, render: (r: AllCartRow) => moneyMinor(r.totalMinor, r.currency, formatNumber), sortValue: (r: AllCartRow) => r.totalMinor },
          { key: "leftAt", header: "Left", render: (r: AllCartRow) => <span className="whitespace-nowrap">{at(r.leftAt)}</span>, sortValue: (r: AllCartRow) => r.leftAt },
          {
            key: "status",
            header: "What happened",
            render: (r: AllCartRow) => {
              const s = statusWords(r, now, zone, at);
              return (
                <span className="flex flex-col items-start gap-0.5">
                  <StatusPill tone={s.tone}>{s.label}</StatusPill>
                  {s.detail && <span className="text-micro text-muted-foreground">{s.detail}</span>}
                </span>
              );
            },
          },
        ]}
      />
      {q.hasNextPage && (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>{q.isFetchingNextPage ? "Loading…" : "Show more"}</Button>
        </div>
      )}
      {q.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">We could not load more carts. Try again.</p>}
      <p className="text-micro text-muted-foreground">
        {full
          ? "Contact details come straight from Shopify, and only owners and admins see them. Having a number isn't permission to send marketing: reminders go only to shoppers who agreed."
          : "Only owners and admins see names and contact details."}
      </p>
    </div>
  );
}

function Shopper({ s }: { s: CartShopper }) {
  const muted = (text: string) => <span className="text-muted-foreground">{text}</span>;
  if ("removed" in s) return muted("Removed at the shopper's request");
  if ("withheld" in s) return muted("Hidden");
  if ("given" in s) {
    if (!s.given) return muted("Not given");
    return s.phoneLast4 ? <span className="tabular-nums">•••{s.phoneLast4}</span> : muted(s.hasPhone ? "Phone hidden" : "No phone");
  }
  if (!s.name && !s.phone && !s.email) return muted("Not given");
  return (
    <span className="flex flex-col items-start">
      <b className="font-semibold">{s.name ?? "No name"}</b>
      {s.phone ? <Copyable value={s.phone} what="phone number" /> : <span className="text-micro text-muted-foreground">No phone</span>}
      {s.email ? <Copyable value={s.email} what="email" /> : <span className="text-micro text-muted-foreground">No email</span>}
    </span>
  );
}

function Copyable({ value, what }: { value: string; what: string }) {
  const [state, setState] = useState<"Copy" | "Copied" | "Select to copy">("Copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("Copied");
    } catch {
      setState("Select to copy");
    }
  }
  return (
    <span className="text-micro text-muted-foreground">
      <span className="select-all">{value}</span>{" "}
      <button type="button" className="underline" aria-label={`Copy ${what}`} onClick={() => void copy()}>{state}</button>
    </span>
  );
}
