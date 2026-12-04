"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileClock, Search, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/molecules/empty-state";
import { ContentLedgerTable } from "@/components/growth/content-ledger-table";
import { useAuth } from "@/providers/auth-provider";
import { growthApi, type ContentLedgerResponse } from "@/lib/api/growth";
import {
  analyticsTotalLine,
  LEDGER_WINDOWS,
  nothingInWindowDetail,
  periodPhrase,
  recordBeganLine,
  searchTotalLine,
  summaryHeadline,
} from "@/lib/content-ledger";
import { ErrorState, LoadingState } from "@/components/console";

/**
 * The content ledger — what we published, and what it earned.
 *
 * ★THE ONE SCREEN THAT ANSWERS "WAS ANY OF THIS WORTH IT". Every other content
 * surface in the product is about work going out; this is the only one about
 * what came back, and it is the argument for the subscription.
 *
 * ★★AND ITS HONESTY IS THE WHOLE FEATURE. A ledger that filled its gaps with
 * zeroes would read as "we published four articles and they brought nobody" —
 * which is one missing analytics row away at all times, because the provider
 * stores the top 25 pages per sync and nothing else. Every refusal here was
 * made in the api; this page only phrases them, and `lib/content-ledger.ts`
 * holds the words.
 *
 * ★THE WINDOW FILTERS PUBLICATIONS, NOT MEASUREMENTS. A page inside it is
 * measured over its whole life, so the picker changes WHICH articles are listed
 * and never what any of them is said to have earned.
 */

/** ★THE WINDOWS AND THEIR LABELS COME FROM THE LIB, not from a copy here. The
 *  sentences under the picker name the period the merchant clicked, and they
 *  can only do that if the button and the phrase read the same row. */
const WINDOWS = LEDGER_WINDOWS;

/** Where a merchant goes to make something: the Create page (W1-B). */
const CREATE_HREF = "/dashboard/content/create";

export function WebPagesLedger() {
  const { business } = useAuth();
  const [days, setDays] = useState<number>(WINDOWS[0].days);

  const ledger = useQuery({
    queryKey: ["content-ledger", business?._id ?? "none", days],
    queryFn: () => growthApi.contentLedger(days),
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  return (
    <section aria-labelledby="results-web-pages" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="results-web-pages" className="font-display text-[0.9375rem] font-semibold">Web pages you published</h2>
          <p className="text-sm text-muted-foreground">Counted over their own window, not the page window above: {periodPhrase(days)}.</p>
        </div>
        <div className="flex shrink-0 gap-1 rounded-md border p-0.5" role="group" aria-label="Web page window">
          {WINDOWS.map((w) => (
            <Button key={w.days} type="button" size="sm" variant={days === w.days ? "secondary" : "ghost"} className="h-7 px-3 text-xs" aria-pressed={days === w.days} onClick={() => setDays(w.days)}>
              {w.label}
            </Button>
          ))}
        </div>
      </div>
      {ledger.isPending ? (
        <LoadingState shape="table" label="Loading your web pages" />
      ) : ledger.isError ? (
        <ErrorState what="your web page results" onRetry={() => void ledger.refetch()} />
      ) : (
        <LedgerBody data={ledger.data} />
      )}
    </section>
  );
}

function LedgerBody({ data }: { data: ContentLedgerResponse }) {
  const began = recordBeganLine(data);

  if (data.rows.length === 0) {
    // ★★TWO EMPTY STATES, BECAUSE THERE ARE TWO REASONS, AND `stampedFrom` IS
    // WHAT TELLS THEM APART. A first version had one and asserted the harder
    // of the two: it told a merchant who published in February and happened to
    // be looking at 90 days that the ledger holds nothing recoverable and
    // "starts from your next one" — while the response in hand already proved
    // otherwise.
    const everPublished = data.stampedFrom !== null;
    return (
      <EmptyState
        icon={FileClock}
        title={
          everPublished
            ? `Nothing published in ${periodPhrase(data.period.days)}`
            : "Nothing published through Peakhour yet"
        }
        description={
          everPublished
            ? // ★IT NAMES WHAT IT DOES HOLD, so a merchant who published
              // earlier is pointed at the longer window rather than told their
              // work is gone — and at the LONGEST window, where there is no
              // longer one to point at, it says so instead of asking for the
              // impossible. That branch lives in the lib, with the phrase it
              // has to agree with.
              nothingInWindowDetail(data.stampedFrom as string, data.period.days)
            : // ★★AND THE REASON THE RECORD MAY BE SHORT IS OURS, NOT THEIRS.
              // Nothing recorded which page came from which publish until the
              // ledger shipped, and that link cannot be reconstructed.
              "Publish a page to your website from Peakhour and it appears here with what it earned. Articles published before this was switched on can't be matched back to their publish, so Results starts from your next one."
        }
      >
        {everPublished ? null : (
          <Button asChild className="mt-6">
            <Link href={CREATE_HREF}>Go and create something</Link>
          </Button>
        )}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 pt-6">
          <p className="text-lg font-semibold">
            {summaryHeadline(data.summary, data.truncated, data.period.days)}
          </p>
          {/* ★★THE TWO TOTALS ARE SEPARATE LINES, NOT ONE ROW OF TILES. They
              measure different things over different spans — a window against a
              set of per-page lifetimes — and side by side as bare numbers they
              read as two halves of one figure. */}
          <div className="space-y-2">
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Search className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{searchTotalLine(data.summary)}</span>
            </p>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{analyticsTotalLine(data.summary)}</span>
            </p>
          </div>
          {began ? <p className="text-xs text-muted-foreground">{began}</p> : null}
        </CardContent>
      </Card>

      <ContentLedgerTable rows={data.rows} />
    </div>
  );
}
