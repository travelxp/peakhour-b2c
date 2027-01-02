"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tile } from "@/components/console/tile";
import { StatusPill } from "@/components/console/status-pill";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { Amount, Chips, MonthPicker, OwnerAdminOnly, PartialNotice, PeaksPageFrame } from "@/components/peaks/record-parts";
import { isOwnerAdminOnly, useMonthlySummary, usePeaksRecord } from "@/hooks/use-peaks-record";
import { useAuth } from "@/providers/auth-provider";
import { API_BASE_URL } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { openFeedback } from "@/lib/dashboard-events";
import { CHARGES_CSV_PATH, chargeAmount, chargeAmountSpoken } from "@/lib/charge-record";
import { PeaksAmount } from "@/components/peaks/peaks-text";
import { fmtNum } from "@/lib/number-format";
import { AREA_LABELS, MONTH_RE, addedSources, areaLabel, lineClock, lineDay, monthIn, monthName, recordParams, recordRows, starterWords, statusOf, type RecordFilters, type RecordLine, type RecordRow } from "@/lib/peaks-record";

const STARTED = [
  { key: "", label: "Anyone" },
  { key: "person", label: "A person" },
  { key: "peakhour", label: "Peakhour by itself" },
];
const KINDS = [
  { key: "", label: "All" },
  { key: "charged", label: "Charged" },
  { key: "given_back", label: "Given back" },
  { key: "added", label: "Added" },
  { key: "free", label: "Free" },
];
const AREAS = [{ key: "", label: "All" }, ...Object.entries(AREA_LABELS).map(([key, label]) => ({ key, label }))];

const businessOf = (l: RecordLine) => l.businessName ?? (l.scope === "account" ? "Whole account" : "Not recorded");

function Signed({ credits }: { credits: number }) {
  return (
    <PeaksAmount>
      <span aria-hidden="true">{chargeAmount(credits)}</span>
      <span className="sr-only">{chargeAmountSpoken(credits)}</span>
    </PeaksAmount>
  );
}

/** What an opened line says: the price shown before, when it was charged, its reference, and the way to say something is wrong. */
function Detail({ line, zone }: { line: RecordLine; zone: string }) {
  const when = `${lineDay(line.at, zone)}, ${lineClock(line.at, zone)}`;
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {line.kind === "charge" ? (
          <>
            <dt className="text-muted-foreground">Price shown before</dt>
            <dd>{line.quoted === undefined ? "Not recorded" : <><Amount value={line.quoted} /> Peaks</>}</dd>
            <dt className="text-muted-foreground">Charged</dt>
            <dd>
              {line.estimated ? "About " : ""}
              <Amount value={line.credits} /> Peaks, {when}
              {line.estimated ? " (an estimate: the exact amount was not recorded)" : ""}
            </dd>
          </>
        ) : null}
        {line.kind === "not_charged" ? (
          <>
            <dt className="text-muted-foreground">Why</dt>
            <dd>It failed on our side, so nothing was charged.</dd>
          </>
        ) : null}
        {line.reason || line.refund?.reason ? (
          <>
            <dt className="text-muted-foreground">Why</dt>
            <dd>{line.reason ?? line.refund?.reason}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Reference</dt>
        <dd className="break-all font-mono text-xs">{line.id}</dd>
      </dl>
      <Button
        size="sm"
        variant="outline"
        onClick={() => openFeedback({ kind: "bug", error: { message: `A question about a Peaks line: ${line.task}, ${chargeAmount(line.credits)} Peaks, ${when} (reference ${line.id}).`, path: "/dashboard/peaks/charges" } })}
      >
        Something wrong? Raise a ticket
      </Button>
    </div>
  );
}

function Row({ row, zone, atEdge }: { row: RecordRow; zone: string; atEdge: boolean }) {
  const [open, setOpen] = React.useState(false);
  const first = row.lines[0];
  const group = row.lines.length > 1;
  const total = row.lines.reduce((n, l) => n + l.credits, 0);
  const status = statusOf(first);
  const estimated = row.lines.some((l) => l.estimated);
  const when = `${lineDay(first.at, zone)}${group ? "" : `, ${lineClock(first.at, zone)}`}`;
  return (
    <>
      <tr className="border-t align-top" data-line-kind={first.kind}>
        <td className="hidden whitespace-nowrap px-3 py-2 text-muted-foreground sm:table-cell">{when}</td>
        <td className="px-3 py-2">
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="text-left font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
            {first.task}
          </button>
          {first.area ? <span className="text-muted-foreground"> · {areaLabel(first.area)}</span> : null}
          {group ? (
            <span className="block text-micro text-muted-foreground">
              {fmtNum(row.lines.length)} times through the day{atEdge ? " so far" : ""}
            </span>
          ) : null}
          {/* ★ON A PHONE the other columns are a second line, so the work, its Peaks and its status are read without scrolling sideways. */}
          <span data-slot="line-more" className="block text-micro text-muted-foreground sm:hidden">
            {when} · {businessOf(first)} · {starterWords(first.startedBy)}
          </span>
        </td>
        <td className="hidden px-3 py-2 sm:table-cell">{businessOf(first)}</td>
        <td className="hidden px-3 py-2 sm:table-cell">{starterWords(first.startedBy)}</td>
        <td className="px-3 py-2 text-right tabular-nums">
          {first.kind === "free" ? "Free" : first.kind === "not_charged" ? <Amount value={0} /> : <><Signed credits={total} />{estimated ? <span className="block text-micro text-muted-foreground">estimate</span> : null}</>}
          <span className="mt-1 block sm:hidden">
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
          </span>
        </td>
        <td className="hidden px-3 py-2 sm:table-cell">
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
        </td>
      </tr>
      {open ? (
        <tr className="bg-muted/40">
          <td colSpan={6} className="px-3 py-3 sm:pl-28">
            <div className="space-y-4">
              {row.lines.map((l) => (
                <Detail key={`${l.kind}:${l.id}`} line={l} zone={zone} />
              ))}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Record({ zone, filters, set }: { zone: string; filters: RecordFilters; set: (patch: Partial<RecordFilters>) => void }) {
  const { businesses } = useAuth();
  const record = usePeaksRecord(filters, true);
  const summary = useMonthlySummary(filters.month, filters.business, true);
  const [words, setWords] = React.useState(filters.q);
  // the search is sent when typing pauses, not on every letter
  React.useEffect(() => {
    if (words === filters.q) return;
    const timer = setTimeout(() => set({ q: words }), 400);
    return () => clearTimeout(timer);
  }, [words, filters.q, set]);

  if (isOwnerAdminOnly(record.error) || isOwnerAdminOnly(summary.error)) return <OwnerAdminOnly />;

  // pages are read one after another, so a line on a boundary can arrive twice
  const seen = new Set<string>();
  const lines = (record.data?.pages.flatMap((p) => p.charges) ?? []).filter((l) => {
    const key = `${l.kind}:${l.id}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
  const rows = recordRows(lines, zone);
  const page = record.data?.pages[0];
  const sources = addedSources(record.data?.pages ?? []);
  const s = summary.data;
  const name = monthName(filters.month, true);
  const unread = "Couldn't be read";
  const added = s?.added;
  const addedKnown = added ? (added.plan ?? 0) + (added.bought ?? 0) + (added.bonus ?? 0) : 0;
  // ★A PART THAT COULD NOT BE READ makes no figure: a sum of the rest would read as the whole.
  const addedUnread = !!added && (added.planStatus === "unavailable" || added.bought === null || added.bonus === null);
  // ★NO FIGURE while the plan's part is unknown. A plan that has not renewed yet this month, or meters none, is known: it added nothing so far.
  const planUnknown = !!added && added.plan === null && added.planStatus !== "not_renewed_yet" && added.planStatus !== "not_applicable";
  const addedNote = added?.packsStatus === "incomplete" ? "some purchases are missing" : added?.planStatus === "not_renewed_yet" ? "monthly Peaks not renewed yet this month" : "monthly Peaks and packs";
  const filtered = !!(filters.business || filters.area || filters.startedBy || filters.kind || filters.q);

  return (
    <>
      {summary.isError ? (
        <ErrorState what={`${name}'s totals`} reason="Your Peaks are not affected." onRetry={() => void summary.refetch()} />
      ) : !s ? (
        <LoadingState shape="tiles" label="Loading totals" />
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(10rem,1fr))]">
          <Tile label={`Charged in ${name}`} {...(s.totals ? { value: <Amount value={s.totals.charged} />, source: `${fmtNum(s.totals.pieces)} pieces of work` } : { na: unread })} />
          <Tile label="Given back" {...(s.totals ? { value: <Amount value={s.totals.givenBack} sign="+" />, source: `${fmtNum(s.totals.givenBackLines)} ${s.totals.givenBackLines === 1 ? "line" : "lines"}` } : { na: unread })} />
          <Tile
            label="Added"
            {...(!added
              ? { na: filters.business ? "Counted for the whole account" : unread }
              : addedUnread
                ? { na: unread }
                : planUnknown
                  ? { na: "Monthly Peaks not recorded" }
                  : { value: <Amount value={addedKnown} sign="+" />, source: addedNote })}
          />
          <Tile label="Free work" {...(s.freeJobs === null ? { na: unread } : { value: `${fmtNum(s.freeJobs)} jobs`, source: "Ask Peakhour and setup, never charged" })} />
        </div>
      )}

      <div className="space-y-3 rounded-lg border bg-card p-3">
        {businesses.length > 1 ? (
          <Chips label="Business" value={filters.business} onChange={(business) => set({ business })} options={[{ key: "", label: businesses.length === 2 ? "Both" : "All" }, ...businesses.map((b) => ({ key: b._id, label: b.name }))]} />
        ) : null}
        <Chips label="Area" value={filters.area} options={AREAS} onChange={(area) => set({ area })} />
        <Chips label="Started by" value={filters.startedBy} options={STARTED} onChange={(startedBy) => set({ startedBy })} />
        <Chips label="Kind" value={filters.kind} options={KINDS} onChange={(kind) => set({ kind })} />
        <input type="search" aria-label="Search what was done" placeholder="Search what was done…" maxLength={100} value={words} onChange={(e) => setWords(e.target.value)} className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-sm" />
      </div>

      {page?.completeFrom && page.partialBefore ? <PartialNotice completeFrom={page.completeFrom} timeZone={zone} /> : null}
      {sources && (sources.packs !== "ok" || sources.plan === "unavailable") ? (
        <p role="status" className="text-sm text-muted-foreground">Some Peaks added could not be read, so those lines may be missing.</p>
      ) : null}

      {record.isError && !record.data ? (
        <ErrorState what="your charges" reason="Nothing is wrong with your balance." onRetry={() => void record.refetch()} />
      ) : record.isLoading ? (
        <LoadingState shape="table" label="Loading charges" />
      ) : rows.length === 0 && record.hasNextPage ? (
        // ★A NARROWED PAGE CAN COME BACK EMPTY WITH MORE TO READ: that is not "nothing this month"
        <EmptyState
          title="Nothing found yet"
          text="Older lines have not been looked at."
          action={
            <Button size="sm" variant="outline" disabled={record.isFetchingNextPage} onClick={() => void record.fetchNextPage()}>
              {record.isFetchingNextPage ? "Loading…" : record.isFetchNextPageError ? "Try again" : "Show more"}
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState title="Nothing matches these filters" text={`No line in ${name} fits what you chose.`} />
        ) : (
          <EmptyState title="No charges in this month" text="Work you start, and work Peakhour does by itself, will appear here." />
        )
      ) : (
        <div className="rounded-lg border bg-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2.5">
            <h2 className="font-display text-base font-semibold">{monthName(filters.month)}</h2>
            <span className="text-micro text-muted-foreground">newest first · times in {zone} time</span>
          </div>
          <div role="region" aria-label="Charges" tabIndex={0} className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-ring">
            <table className="w-full text-sm sm:min-w-160">
              <thead>
                <tr className="border-t text-left text-micro text-muted-foreground">
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">When</th>
                  <th className="px-3 py-2 font-medium">What was done</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Business</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Started by</th>
                  <th className="px-3 py-2 text-right font-medium">Peaks</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  // ★ANY GROUP OF THE OLDEST LOADED DAY may still gain lines from the next page, not only the last row
                  <Row key={row.key} row={row} zone={zone} atEdge={!!record.hasNextPage && lineDay(row.lines[0].at, zone) === lineDay(lines[lines.length - 1].at, zone)} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 border-t px-3 py-2.5">
            <span className="text-micro text-muted-foreground">Showing {fmtNum(lines.length)} {lines.length === 1 ? "line" : "lines"}</span>
            {record.hasNextPage ? (
              <Button size="sm" variant="outline" disabled={record.isFetchingNextPage} onClick={() => void record.fetchNextPage()}>
                {record.isFetchingNextPage ? "Loading…" : record.isFetchNextPageError ? "Try again" : "Show more"}
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}

function DownloadCsv({ filters }: { filters: RecordFilters }) {
  const [busy, setBusy] = React.useState(false);
  // fetched with the session cookie, so an expired session or a refusal is a message here and not a JSON error in a dead tab
  async function download() {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}${CHARGES_CSV_PATH}?${new URLSearchParams(recordParams(filters))}`, { credentials: "include" });
      if (!res.ok) {
        toast.error(res.status === 401 ? "Your session expired. Refresh the page and try again." : res.status === 403 ? "Only owners and admins can see Peaks." : "We could not make that file. Try again in a moment.");
        return;
      }
      downloadBlob(await res.blob(), `peaks-charges-${filters.month}.csv`);
    } catch {
      toast.error("We could not make that file. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" size="sm" className="gap-2" disabled={busy} onClick={() => void download()}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
      Download CSV
    </Button>
  );
}

/** The filters live in the address, so a view can be shared and the back button undoes one. */
function useRecordFilters() {
  const router = useRouter();
  const pathname = usePathname() ?? "/dashboard/peaks/charges";
  const search = useSearchParams();
  const text = search?.toString() ?? "";
  const set = React.useCallback(
    (patch: Partial<RecordFilters>) => {
      const p = new URLSearchParams(text);
      for (const [k, v] of Object.entries(patch)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
      router.replace(p.toString() ? `${pathname}?${p}` : pathname, { scroll: false });
    },
    [router, pathname, text],
  );
  const read = (zone: string): RecordFilters => {
    const p = new URLSearchParams(text);
    const current = monthIn(new Date(), zone);
    const asked = p.get("month") ?? "";
    return {
      month: MONTH_RE.test(asked) && asked <= current ? asked : current,
      business: p.get("business") ?? "",
      area: p.get("area") ?? "",
      startedBy: p.get("startedBy") ?? "",
      kind: p.get("kind") ?? "",
      q: p.get("q") ?? "",
    };
  };
  return { read, set };
}

export function EveryCharge() {
  const { read, set } = useRecordFilters();
  return (
    <PeaksPageFrame
      title="Every charge"
      description="Each piece of work Peakhour did, what it cost in Peaks, which business it was for and who started it."
      actions={(zone) => {
        const filters = read(zone);
        return (
          <div className="flex flex-wrap items-center gap-2">
            <MonthPicker month={filters.month} current={monthIn(new Date(), zone)} onChange={(month) => set({ month })} />
            <DownloadCsv filters={filters} />
          </div>
        );
      }}
    >
      {(zone) => <Record zone={zone} filters={read(zone)} set={set} />}
    </PeaksPageFrame>
  );
}
