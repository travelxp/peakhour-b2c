"use client";

/**
 * Growth › Campaigns › Reports: Google Ads' own reports for the chosen ad account (carried over from the old Google panel).
 *
 * The six tables Google's Required Minimum Functionality asks for (Account, Campaigns, Ads, Keywords, Search terms, Bidding strategies),
 * every required column shown (`lib/google-reports-view.ts` owns the columns and the words). T3 shape: one window, one table.
 *
 * ★ONE TABLE AT A TIME, READ LIVE. Each table is one Google Ads query against the project's daily quota, so only the table on screen is
 * read, kept five minutes, never prefetched and never re-read on a tab refocus.
 * ★LAST 30 DAYS BY DEFAULT, or a custom range. Days are the account's: Google reads a range in the account's time zone.
 */
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { BreakdownTable, type BreakdownColumn } from "@/components/console/breakdown-table";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { Toolbar } from "@/components/console/toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { googleAdsApi, type GoogleAdAccount, type GoogleAccountReportRow, type GoogleReport, type GoogleReportKey } from "@/lib/api/google-ads";
import {
  GOOGLE_REPORT_COLUMNS,
  GOOGLE_REPORT_DEFAULT_RANGE_LABEL,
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
import { GoogleAccountScope } from "./google-account-scope";

const REPORT_STALE_MS = 5 * 60_000;

type AppliedRange = { from: string; to: string } | null;

/** The Reports tab: Google Ads reports for the account chosen above them. Says how to connect when Google Ads is not connected. */
export function GoogleReportsView() {
  return <GoogleAccountScope>{({ account }) => <Reports account={account} />}</GoogleAccountScope>;
}

function Reports({ account }: { account: GoogleAdAccount }) {
  const [tab, setTab] = React.useState<GoogleReportKey>("account");
  const [mode, setMode] = React.useState<"last30" | "custom">("last30");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [applied, setApplied] = React.useState<AppliedRange>(null);
  const latestDay = googleReportLatestDay(new Date());
  const problem = mode === "custom" ? googleReportRangeProblem(from, to, latestDay) : null;

  return (
    <section aria-labelledby="google-reports-h" className="space-y-4" data-slot="google-reports">
      <header className="space-y-1">
        <h2 id="google-reports-h" className="flex items-center gap-2 font-display text-base font-semibold">
          <ChannelLogo channel="google" size={16} /> Google Ads reports
        </h2>
        <p className="text-sm text-muted-foreground">{GOOGLE_REPORTS_MEASUREMENT_NOTE}</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Dates</span>
          <Select
            value={mode}
            onValueChange={(v) => {
              const next = v === "custom" ? "custom" : "last30";
              setMode(next);
              // Back to the default clears the custom days: typed days beside last-30-day figures read as their range.
              if (next === "last30") {
                setApplied(null);
                setFrom("");
                setTo("");
              }
            }}
          >
            <SelectTrigger aria-label="Dates" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="last30">{GOOGLE_REPORT_DEFAULT_RANGE_LABEL}</SelectItem>
              <SelectItem value="custom">Custom range</SelectItem>
            </SelectContent>
          </Select>
        </label>
        {mode === "custom" ? (
          <>
            <div className="grid gap-1 text-sm">
              <Label htmlFor="google-report-from" className="font-medium">From</Label>
              <Input id="google-report-from" type="date" value={from} max={latestDay} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            </div>
            <div className="grid gap-1 text-sm">
              <Label htmlFor="google-report-to" className="font-medium">To</Label>
              <Input id="google-report-to" type="date" value={to} max={latestDay} onChange={(e) => setTo(e.target.value)} className="w-40" />
            </div>
            <Button type="button" variant="outline" disabled={problem !== null} onClick={() => setApplied({ from, to })}>
              Show
            </Button>
            {problem && (from || to) ? <p className="w-full text-xs text-muted-foreground">{problem}</p> : null}
          </>
        ) : null}
      </div>

      <Toolbar chips={GOOGLE_REPORT_TABS.map((t) => ({ key: t.key, label: t.label }))} value={tab} onChange={(k) => setTab(k as GoogleReportKey)} />

      {/* Only the table on screen is read: its query key is the account, the table and the range. */}
      <ReportTable account={account} report={tab} range={applied} />
    </section>
  );
}

interface Indexed {
  i: number;
  row: unknown;
}

function ReportTable({ account, report, range }: { account: GoogleAdAccount; report: GoogleReportKey; range: AppliedRange }) {
  const meta = GOOGLE_REPORT_TABS.find((t) => t.key === report)!;
  const query = useQuery({
    queryKey: ["google-ads-report", account.id, report, range?.from ?? null, range?.to ?? null],
    queryFn: () => googleAdsApi.getReport(report, account.id, range ?? undefined),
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

  return (
    <div className="space-y-2">
      {/* Which days these are, from the api's own answer: the inputs above may hold days not yet shown. */}
      {data ? <p className="text-sm font-medium">{googleReportRangeSentence(data.range)}</p> : null}
      <p className="text-xs text-muted-foreground">{meta.note}</p>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{googleReportEmptySentence(report, account)}</p>
      ) : (
        <>
          {notServed ? <p className="text-sm text-muted-foreground">{googleAccountNotServedNote(account)}</p> : null}
          <BreakdownTable caption={`${meta.label} report`} columns={tableColumns} rows={indexed} rowKey={(r) => String(r.i)} />
          {data?.truncated ? <p className="text-xs text-muted-foreground">{googleReportTruncatedNote(rows.length)}</p> : null}
        </>
      )}
    </div>
  );
}
