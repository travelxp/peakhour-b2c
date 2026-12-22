"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { useLocale } from "@/hooks/use-locale";
import { downloadBlob } from "@/lib/download";
import { fetchInvoicePdf, type InvoiceRow } from "@/lib/api/billing-settings";
import { taxNote } from "@/lib/subscription-copy";

const DATE: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** The invoices table (Settings > Billing, as drawn): Date, For, Amount, Status, Download. Buy Peaks opens the existing Peaks page, never a second purchase path. */
export function InvoicesCard({ query }: { query: { data: InvoiceRow[] | undefined; isLoading: boolean; isError: boolean; refetch: () => unknown } }) {
  const { formatDate, formatNumber } = useLocale();
  const [busy, setBusy] = useState<string | null>(null);
  const rows = query.data ?? [];
  const amount = (r: InvoiceRow) => formatNumber(Number(r.grandTotal), { style: "currency", currency: r.currency, minimumFractionDigits: 0, maximumFractionDigits: 2 });

  async function download(r: InvoiceRow) {
    setBusy(r._id);
    const res = await fetchInvoicePdf(r._id);
    setBusy(null);
    if (!res.ok) {
      toast.error(res.reason === "session" ? "Your session expired. Refresh the page and try again." : "Couldn't download the invoice. Try again.");
      return;
    }
    downloadBlob(res.blob, `${r.invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`);
  }

  const note = taxNote(rows);
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle>Invoices</CardTitle>
        <Link href="/dashboard/peaks" className="text-sm underline underline-offset-2">
          Buy Peaks
        </Link>
      </CardHeader>
      <CardContent className="grid gap-3">
        {query.isError && !query.data ? (
          <ErrorState what="your invoices" onRetry={() => void query.refetch()} />
        ) : query.isLoading ? (
          <div className="h-20 animate-pulse rounded-lg bg-muted/60" role="status" aria-label="Loading invoices" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Your invoices will appear here after your first payment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Date</th>
                  <th scope="col" className="py-2 pr-3 font-medium">For</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Amount</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Status</th>
                  <th scope="col" className="py-2 font-medium"><span className="sr-only">Download</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r._id} className="border-b last:border-0">
                    <td className="whitespace-nowrap py-2 pr-3">{formatDate(r.issuedAt, DATE)}</td>
                    <td className="py-2 pr-3">{r.description || r.invoiceNumber}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{amount(r)}</td>
                    <td className="py-2 pr-3">
                      <StatusPill tone={r.paid ? "ok" : "med"}>{r.paid ? "Paid" : "Void"}</StatusPill>
                    </td>
                    <td className="py-2 text-right">
                      <Button size="sm" variant="ghost" disabled={busy === r._id} aria-label={`Download invoice ${r.invoiceNumber}`} onClick={() => void download(r)}>
                        {busy === r._id ? "Downloading…" : "Download"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </CardContent>
    </Card>
  );
}
