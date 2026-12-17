import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContentStats } from "./shared";

/** The ad rating is Peakhour's guess from reading the issue, 0 to 10; it is never a result from real ads. */
export function adRatingText(score: number): string {
  return `Peakhour's guess: ${score} of 10`;
}

/**
 * The three plain counts under "Your old issues", from GET /v1/content/stats (no weighted score):
 * read = tagged of total; good to reuse = issues that stay useful all year (evergreen);
 * good for an ad = rated 7 or more. A "not rated" issue counts in none of the ad numbers.
 */
export function oldIssueCounts(s: Pick<ContentStats, "total" | "tagged" | "highPotential"> & { evergreen?: number }) {
  return { total: s.total, read: s.tagged, reuse: s.evergreen ?? 0, ad: s.highPotential };
}

export function OldIssuesCard({ stats, loading, error, onRetry }: { stats?: ContentStats; loading: boolean; error: boolean; onRetry: () => void }) {
  return (
    <Card aria-labelledby="old-issues-title">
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
        ) : error || !stats ? (
          <p role="alert" className="text-sm text-muted-foreground">
            Couldn&apos;t load your issues. Nothing was changed in Beehiiv.{" "}
            <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={onRetry}>Try again</button>
          </p>
        ) : (
          <dl className="space-y-1.5 text-sm">
            {(() => {
              const c = oldIssueCounts(stats);
              return (
                <>
                  <Row label="Read by Peakhour" value={`${c.read} of ${c.total}`} />
                  <Row label="Good to reuse" value={String(c.reuse)} />
                  <Row label="Good for an ad, Peakhour's guess" value={String(c.ad)} />
                </>
              );
            })()}
            <p className="pt-1 text-xs text-muted-foreground">
              The ad rating is Peakhour&apos;s guess from reading the issue, 0 to 10. It is not a result from real ads.
            </p>
          </dl>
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
