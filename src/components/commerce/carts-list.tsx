"use client";

import { Button } from "@/components/ui/button";
import { BreakdownTable } from "@/components/console/breakdown-table";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useCartList, useCartOptions, useCartPreview } from "@/hooks/use-wa-marketing";
import { useLocale } from "@/hooks/use-locale";
import { OUTCOME_TONE, moneyMinor, nowWords, reminderShort, whenWord, type CartRow } from "@/lib/wa-marketing";

/**
 * Commerce › Abandoned carts: the carts themselves (CM-CARTS, CARTS). One row per cart Peakhour is watching or has handled in the page's window: the shopper's number with all but three digits hidden, what was in the cart
 * and its total, when it was left, the reminders sent and what the cart is now ("24-hour reminder tomorrow", "Ordered · recovered"). Loaded a page at a time.
 * No name is shown: Peakhour does not keep shoppers' names or numbers. The day word of a waiting cart's next reminder is the STORE's calendar day, never the browser's.
 */
export function CartsList({ delayMinutes = 60, window: w }: { delayMinutes?: number; window?: { from: string; to: string } }) {
  const q = useCartList(w);
  const opts = useCartOptions();
  const { formatNumber, formatDateTime } = useLocale();
  if (q.isPending) return <LoadingState shape="list" label="Loading your carts" />;
  if (q.isError || !q.data) return <ErrorState what="your carts" reason="Nothing was changed." onRetry={() => void q.refetch()} />;
  const rows = q.data.pages.flatMap((p) => p.carts);
  const zone = opts.data?.zone ?? null;
  const now = new Date();
  const nextWord = (r: CartRow): string | null => (r.next && zone ? whenWord(r.next.at, now, zone) : r.next ? formatDateTime(r.next.at) : null);
  return (
    <div className="flex flex-col gap-2">
      <BreakdownTable
        caption="Carts"
        rowKey={(r: CartRow) => r.id}
        rows={rows}
        empty={<p className="text-sm text-muted-foreground">No carts in this period. A cart appears here once a shopper who agreed to WhatsApp messages leaves it.</p>}
        columns={[
          { key: "phone", header: "Shopper", render: (r: CartRow) => r.phone ?? "—" },
          { key: "items", header: "Cart", render: (r: CartRow) => (r.items ? `${r.items} · ${moneyMinor(r.totalMinor, r.currency, formatNumber)}` : moneyMinor(r.totalMinor, r.currency, formatNumber)), sortValue: (r: CartRow) => r.totalMinor },
          { key: "leftAt", header: "Left", render: (r: CartRow) => formatDateTime(r.leftAt), sortValue: (r: CartRow) => r.leftAt },
          { key: "reminders", header: "Reminders", render: (r: CartRow) => (r.reminders.length === 0 ? "None sent" : r.reminders.map((x) => reminderShort(x, delayMinutes)).join(", ")) },
          {
            key: "outcome",
            header: "Now",
            render: (r: CartRow) => (
              <span className="flex flex-col items-start gap-0.5">
                <StatusPill tone={OUTCOME_TONE[r.outcome]}>{nowWords(r, delayMinutes, nextWord(r))}</StatusPill>
                {r.reason && <span className="text-micro text-muted-foreground">{r.reason}</span>}
              </span>
            ),
          },
        ]}
      />
      <p className="text-micro text-muted-foreground">Reminders stop when the shopper orders, replies STOP or withdraws consent. A recovered order counts once: here, not again under a promo. Only shoppers who agreed to WhatsApp messages are listed.</p>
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
  if (!p.available) return <p className="text-sm text-muted-foreground">{p.note}</p>;
  return (
    <div className="flex flex-col gap-1.5" data-cart-preview="ready">
      <div className="max-w-sm rounded-lg border bg-muted/40 p-3 text-sm">
        {p.header && <p className="font-semibold">{p.header}</p>}
        <p className="mt-1 whitespace-pre-line">{p.body}</p>
        {p.footer && <p className="mt-2 text-micro text-muted-foreground">{p.footer}</p>}
        {p.buttons.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {p.buttons.map((b, i) => (
              <span key={`${i}-${b}`} className="rounded-md border bg-background px-2 py-0.5 text-micro font-medium">{b}</span>
            ))}
          </div>
        )}
      </div>
      <span className="text-micro text-muted-foreground">{p.note}</span>
    </div>
  );
}
