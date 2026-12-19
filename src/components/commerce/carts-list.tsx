"use client";

import { Button } from "@/components/ui/button";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useCartList, useCartPreview } from "@/hooks/use-wa-marketing";
import { useLocale } from "@/hooks/use-locale";
import { CART_STOP_NOTE, OUTCOME_TONE, moneyMinor, reminderPhrase, type CartRow } from "@/lib/wa-marketing";

/**
 * Commerce › Abandoned carts: the carts themselves (CM-CARTS). One row per cart Peakhour is watching or has handled: the shopper's number with all but
 * three digits hidden, what was in the cart and its total, when it was left, the reminders sent and what happened. Loaded a page at a time.
 * No name is shown: Peakhour does not keep shoppers' names or numbers.
 */
export function CartsList() {
  const q = useCartList();
  const { formatNumber, formatDateTime } = useLocale();
  if (q.isPending) return <LoadingState shape="list" label="Loading your carts" />;
  if (q.isError || !q.data) return <ErrorState what="your carts" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const rows = q.data.pages.flatMap((p) => p.carts);
  return (
    <div className="flex flex-col gap-2">
      <BreakdownTable
        caption="Carts"
        rowKey={(r: CartRow) => r.id}
        rows={rows}
        empty={<p className="text-sm text-muted-foreground">No carts yet. A cart appears here once a shopper who agreed to WhatsApp messages leaves it.</p>}
        columns={[
          { key: "phone", header: "Shopper", render: (r: CartRow) => r.phone ?? "—" },
          { key: "items", header: "Cart", render: (r: CartRow) => r.items ?? "—" },
          { key: "total", header: "Total", numeric: true, render: (r: CartRow) => moneyMinor(r.totalMinor, r.currency, formatNumber), sortValue: (r: CartRow) => r.totalMinor },
          { key: "leftAt", header: "Left", render: (r: CartRow) => formatDateTime(r.leftAt), sortValue: (r: CartRow) => r.leftAt },
          { key: "reminders", header: "Reminders", render: (r: CartRow) => (r.reminders.length === 0 ? "None sent" : r.reminders.map(reminderPhrase).join(", ")) },
          {
            key: "outcome",
            header: "What happened",
            render: (r: CartRow) => (
              <span className="flex flex-col items-start gap-0.5">
                <StatusPill tone={OUTCOME_TONE[r.outcome]}>{r.outcomeLabel}</StatusPill>
                {r.reason && <span className="text-micro text-muted-foreground">{r.reason}</span>}
              </span>
            ),
          },
        ]}
      />
      <p className="text-micro text-muted-foreground">{CART_STOP_NOTE} Only shoppers who agreed to WhatsApp messages are listed.</p>
      {q.hasNextPage && (
        <div>
          <Button variant="outline" onClick={() => void q.fetchNextPage()} disabled={q.isFetchingNextPage}>{q.isFetchingNextPage ? "Loading…" : "Show more"}</Button>
        </div>
      )}
      {q.isFetchNextPageError && <p role="alert" className="text-sm text-destructive">We could not load more carts. Try again.</p>}
    </div>
  );
}

/** The cart reminder as a shopper sees it, with sample values, beside the switches. Read-only. */
export function CartMessagePreview() {
  const q = useCartPreview();
  if (q.isPending) return <LoadingState shape="list" label="Loading the message" />;
  if (q.isError || !q.data) return <ErrorState what="the reminder message" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const p = q.data;
  if (!p.available) return <p className="text-sm text-muted-foreground">The cart reminder message is not set up yet, so there is nothing to preview.</p>;
  return (
    <div className="flex flex-col gap-1.5" data-cart-preview="ready">
      <div className="max-w-sm rounded-lg border bg-muted/40 p-3 text-sm">
        {p.header && <p className="font-semibold">{p.header}</p>}
        <p className="mt-1 whitespace-pre-line">{p.body}</p>
        {p.footer && <p className="mt-2 text-micro text-muted-foreground">{p.footer}</p>}
        {p.buttons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {p.buttons.map((b) => (
              <span key={b} className="rounded-md border bg-background px-2 py-0.5 text-micro font-medium">{b}</span>
            ))}
          </div>
        )}
      </div>
      <span className="text-micro text-muted-foreground">{p.note}</span>
    </div>
  );
}
