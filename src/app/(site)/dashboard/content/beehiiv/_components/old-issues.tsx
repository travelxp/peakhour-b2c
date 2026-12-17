import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContentStats } from "./shared";

/** The ad rating is Peakhour's guess from reading the issue, 1 to 10 (the stored range); it is never a result from real ads. */
export function adRatingText(score: number): string {
  return `Peakhour's guess: ${score} of 10`;
}

/**
 * The three plain counts under "Your old issues", from GET /v1/content/stats (no weighted score):
 * read = tagged of total; good to reuse = issues that stay useful all year (evergreen), or null when the api sent neither the count
 * nor the share (never an invented 0); good for an ad = rated 7 or more. A "not rated" issue counts in none of the ad numbers.
 */
export function oldIssueCounts(s: Pick<ContentStats, "total" | "tagged" | "highPotential"> & { evergreen?: number; evergreenPercent?: number }) {
  const reuse = typeof s.evergreen === "number" ? s.evergreen : typeof s.evergreenPercent === "number" ? Math.round((s.evergreenPercent * s.tagged) / 100) : null;
  return { total: s.total, read: s.tagged, reuse, ad: s.highPotential };
}

export function OldIssuesCard({ stats, loading, error, fetching = false, onRetry }: {
  stats?: ContentStats;
  loading: boolean;
  /** The read failed. Shown only when there is no data to show: a failed refetch keeps the last numbers. */
  error: boolean;
  /** A read is running (the retry button is disabled and the card says so). */
  fetching?: boolean;
  onRetry: () => void;
}) {
  return (
    <Card role="region" aria-labelledby="old-issues-title" aria-busy={loading || fetching}>
      <CardHeader className="flex-row items-baseline justify-between gap-2 pb-2">
        <CardTitle id="old-issues-title" className="text-lg">Your old issues</CardTitle>
        {stats ? <span className="text-sm text-muted-foreground">{stats.total} in all</span> : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
          </div>
        ) : !stats ? (
          <p role={error ? "alert" : undefined} className="text-sm text-muted-foreground">
            {fetching ? "Getting your issues…" : "Couldn't load your issues. Nothing was changed in Beehiiv."}{" "}
            <button type="button" disabled={fetching} className="font-medium text-foreground underline underline-offset-2 disabled:opacity-50" onClick={onRetry}>
              {fetching ? "Trying…" : "Try again"}
            </button>
          </p>
        ) : (
          <div className="space-y-1.5">
            <dl className="space-y-1.5 text-sm">
              {(() => {
                const c = oldIssueCounts(stats);
                return (
                  <>
                    <Row label="Read by Peakhour" value={`${c.read} of ${c.total}`} />
                    <Row label="Good to reuse" value={c.reuse === null ? "—" : String(c.reuse)} />
                    <Row label="Good for an ad, Peakhour's guess" value={String(c.ad)} />
                  </>
                );
              })()}
            </dl>
            <p className="pt-1 text-xs text-muted-foreground">
              The ad rating is Peakhour&apos;s guess from reading the issue, 1 to 10. It is not a result from real ads.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt>{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}
