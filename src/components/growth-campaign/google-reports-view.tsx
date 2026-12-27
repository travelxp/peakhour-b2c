"use client";

/**
 * Growth › Campaigns › Reports: Google Ads' own reports for the chosen ad account (carried over from the old Google panel).
 *
 * The six tables Google's Required Minimum Functionality asks for (Account, Campaigns, Ads, Keywords, Search terms, Bidding strategies),
 * every required column shown (`lib/google-reports-view.ts` owns the columns and the words). T3 shape: one window, one table.
 *
 * ★ONE TABLE AT A TIME, READ LIVE. Each table is one Google Ads query against the project's daily quota, so only the table on screen is
 * read, kept five minutes, never prefetched and never re-read on a tab refocus.
 * ★THE CONSOLE WINDOW (7d, 28d, 90d or custom, in the address). Days are the account's: Google reads a range in the account's time zone.
 */
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Toolbar } from "@/components/console/toolbar";
import { useWindow } from "@/components/console/window-picker";
import { useAuth } from "@/providers/auth-provider";
import { googleAdsApi, type GoogleAdAccount, type GoogleAccountReportRow, type GoogleKeywordReportRow, type GoogleReport, type GoogleReportKey } from "@/lib/api/google-ads";
import {
  GOOGLE_REPORT_COLUMNS,
  GOOGLE_REPORT_DEFAULT_TAB,
  GOOGLE_REPORT_TABS,
  GOOGLE_REPORTS_MEASUREMENT_NOTE,
  googleAccountHasNotServed,
  googleAccountNotServedNote,
  googleReportEmptySentence,
  googleReportErrorMessage,
  googleReportLatestDay,
  googleReportRangeProblem,
  googleReportRangeSentence,
  googleReportTruncatedNote,
  type GoogleReportColumn,
} from "@/lib/google-reports-view";
import { keywordStandouts, reportCsv } from "@/lib/google-reports-insights";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { GoogleAccountScope } from "./google-account-scope";

const REPORT_STALE_MS = 5 * 60_000;

/** The Reports tab: Google Ads reports for the account chosen above them, over the page's window. Says how to connect when Google Ads is not connected. */
export function GoogleReportsView() {
  return <GoogleAccountScope>{({ account }) => <Reports account={account} />}</GoogleAccountScope>;
}

function Reports({ account }: { account: GoogleAdAccount }) {
  const [tab, setTab] = React.useState<GoogleReportKey>(GOOGLE_REPORT_DEFAULT_TAB);
  // The window is the page's (kept in the address, as on the Campaigns tab); its picker sits in the page header.
  const w = useWindow();
  const problem = googleReportRangeProblem(w.from, w.to, googleReportLatestDay(new Date()));

  return (
    <section aria-labelledby="google-reports-h" className="space-y-4" data-slot="google-reports">
      <header className="space-y-1">
        <h2 id="google-reports-h" className="flex items-center gap-2 font-display text-base font-semibold">
          <ChannelLogo channel="google" size={16} /> Google Ads reports
        </h2>
        <p className="text-sm text-muted-foreground">{GOOGLE_REPORTS_MEASUREMENT_NOTE}</p>
      </header>

      <Toolbar chips={GOOGLE_REPORT_TABS.map((t) => ({ key: t.key, label: t.label }))} value={tab} onChange={(k) => setTab(k as GoogleReportKey)} />

      {/* Only the table on screen is read: its query key is the business, the account, the table and the range. */}
      {problem ? <p className="text-sm text-muted-foreground">{problem}</p> : <ReportTable account={account} report={tab} range={{ from: w.from, to: w.to }} />}
    </section>
  );
}

interface Indexed {
  i: number;
  row: unknown;
}

function ReportTable({ account, report, range }: { account: GoogleAdAccount; report: GoogleReportKey; range: { from: string; to: string } }) {
  const { business } = useAuth();
  const meta = GOOGLE_REPORT_TABS.find((t) => t.key === report)!;
  const query = useQuery({
    queryKey: ["google-ads-report", business?._id ?? "none", account.id, report, range.from, range.to],
    queryFn: () => googleAdsApi.getReport(report, account.id, range),
    enabled: !!business,
    retry: false,
    staleTime: REPORT_STALE_MS,
    // Each read is a Google Ads operation: a tab refocus is not a merchant asking again.
    refetchOnWindowFocus: false,
  });

  // `isPending`, not `isLoading`: a query paused offline has no data and no error, and would read as an account that never served.
  if (query.isPending) return <LoadingState shape="table" label="Loading the report" />;
  // A failed read is NOT an empty report.
  if (query.isError) return <ErrorState what={`the ${meta.label.toLowerCase()} report`} reason={googleReportErrorMessage(query.error)} onRetry={() => void query.refetch()} />;

  const data = query.data as GoogleReport | undefined;
  const rows = (data?.rows ?? []) as unknown[];
  const columns = GOOGLE_REPORT_COLUMNS[report] as ReadonlyArray<GoogleReportColumn<unknown>>;
  // The account's currency, else Google's own: the account list may not carry one; the account report's row does. `||`: an empty code is no code.
  const currency = account.currencyCode || (report === "account" ? (rows[0] as GoogleAccountReportRow | undefined)?.currencyCode : undefined);
  const notServed = report === "account" && rows.length > 0 && googleAccountHasNotServed(rows as GoogleAccountReportRow[]);

  const tableColumns: BreakdownColumn<Indexed>[] = columns.map((c) => ({
    key: c.key,
    header: c.header,
    numeric: c.numeric,
    render: (r) => c.cell(r.row, currency),
    // Sorts on the figure Google sent, not on its formatted words.
    ...(c.numeric ? { sortValue: (r: Indexed) => ((r.row as Record<string, unknown>)[c.key] as number | undefined) ?? 0 } : {}),
  }));
  // A read-only table: the position is the key.
  const indexed: Indexed[] = rows.map((row, i) => ({ i, row }));

  const standouts = report === "keywords" ? keywordStandouts(rows as GoogleKeywordReportRow[], currency) : [];

  return (
    <div className="space-y-2">
      {standouts.length > 0 ? (
        <section aria-labelledby="google-standout-h" className="divide-y rounded-lg border bg-card" data-slot="google-standouts">
          <div className="flex items-baseline justify-between gap-2 px-4 py-2.5">
            <h3 id="google-standout-h" className="text-sm font-semibold">What stands out</h3>
            <span className="text-xs text-muted-foreground">{data ? googleReportRangeSentence(data.range) : ""} Google only</span>
          </div>
          {standouts.map((s) => (
            <div key={s.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span aria-hidden className="grid size-7 place-items-center rounded-full bg-muted">{s.icon}</span>
              <span className="min-w-0 flex-1">
                <b className="block font-medium">{s.title}</b>
                <span className="text-xs text-muted-foreground">{s.detail}</span>
              </span>
              {s.key === "waste" ? (
                <Button asChild size="sm">
                  <Link href={CAMPAIGNS_ROUTE}>Open the campaigns</Link>
                </Button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}
      {/* Which days these are, from the api's own answer: the inputs above may hold days not yet shown. */}
      {data ? <p className="text-sm font-medium">{googleReportRangeSentence(data.range)}</p> : null}
      <p className="text-xs text-muted-foreground">{meta.note}</p>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{googleReportEmptySentence(report, account)}</p>
      ) : (
        <>
          {notServed ? <p className="text-sm text-muted-foreground">{googleAccountNotServedNote(account)}</p> : null}
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => downloadCsv(`google-${report}-${data?.range && "from" in data.range ? data.range.from : "last-30-days"}.csv`, reportCsv(columns, rows, currency))}>
              <Download aria-hidden className="mr-1.5 size-3.5" />
              Download this table
            </Button>
          </div>
          <BreakdownTable caption={`${meta.label} report`} columns={tableColumns} rows={indexed} rowKey={(r) => String(r.i)} />
          {data?.truncated ? <p className="text-xs text-muted-foreground">{googleReportTruncatedNote(rows.length)}</p> : null}
        </>
      )}
    </div>
  );
}

/** The rows already on screen, saved as a file: made here, so no api read and nothing Google was not already asked. */
function downloadCsv(filename: string, text: string) {
  // ★A BYTE-ORDER MARK, so Excel reads "₹" and every non-Latin search term as UTF-8 instead of mangling it.
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  // ★NOT AT ONCE: some browsers start the download after the click returns, and a revoked URL is an empty file.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
