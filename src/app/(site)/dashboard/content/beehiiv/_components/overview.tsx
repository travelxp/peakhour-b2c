"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { Tile, TileGrid } from "@/components/console/tile";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { useAuth } from "@/providers/auth-provider";
import { contentChannelKey } from "@/lib/content-console";
import { formatDate, formatDateTime } from "@/lib/locale";
import { countText, openRateText, readTotal } from "@/lib/newsletter-view";
import { useNewsletterOverview, type NewsletterOverview } from "@/lib/api/newsletter-page";
import type { ContentStats } from "./shared";
import { OldIssuesCard } from "./old-issues";

type Mode = "untagged" | "incomplete";

/** The Overview tab of the Newsletter page: tonight's issue and what waits on you, readers and results, three issues to use again, your old issues, settings. */
export function NewsletterOverviewTab({ stats, statsLoading, statsError, statsFetching, onRetryStats, onRead, reading, onReuse }: {
  stats?: ContentStats;
  statsLoading: boolean;
  statsError: boolean;
  statsFetching: boolean;
  onRetryStats: () => void;
  /** Starts the reading job (the page's `startAnalysis`). */
  onRead: (mode: Mode) => void;
  reading: boolean;
  onReuse: (draftId: string) => void;
}) {
  const q = useNewsletterOverview();
  const summary = useHomeSummary();
  const health = summary.data?.channels.find((c) => contentChannelKey(c.key) === "beehiiv")?.health;
  const connected = health ? health !== "disconnected" : null;

  if (q.isPending) return <LoadingState shape="tiles" label="Getting your issues…" />;
  if (q.isError || !q.data) return <ErrorState what="your issues" reason="Nothing was changed in Beehiiv." onRetry={() => void q.refetch()} />;
  const o = q.data;

  if (o.issues.total === 0) {
    // not connected is a different state from connected with nothing sent: the first one is a way in, the second is just empty
    return connected === false ? (
      <EmptyState title="Connect Beehiiv" text="Bring in your past issues and reuse the best ones." action={<Button asChild><Link href="/dashboard/integrations">Connect Beehiiv</Link></Button>} />
    ) : (
      <EmptyState title="No issues yet" text="Beehiiv is connected, but nothing has been sent from it." />
    );
  }

  return (
    <div className="flex flex-col gap-3.5">
      <Waiting o={o} onRead={onRead} reading={reading} />
      <Figures o={o} />
      <UseAgain issues={o.useAgain} onReuse={onReuse} />
      <OldIssuesCard stats={stats} loading={statsLoading} error={statsError} fetching={statsFetching} onRetry={onRetryStats} />
      <Settings />
    </div>
  );
}

function Waiting({ o, onRead, reading }: { o: NewsletterOverview; onRead: (mode: Mode) => void; reading: boolean }) {
  const { user } = useAuth();
  const prefs = user?.preferences ?? null;
  const [confirm, setConfirm] = useState<Mode | null>(null);
  const viewerNote = useRoleNote("edit", "read issues");
  const { unread, halfRead, total } = o.issues;
  if (!o.waiting && unread === 0 && halfRead === 0) return null;
  const each = o.readPeaksEach;
  const unreadTotal = readTotal(unread, each);
  const halfTotal = readTotal(halfRead, each);
  const rest = Math.max(0, total - halfRead);
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="nl-waiting">
      <h2 id="nl-waiting" className="font-display text-[0.9375rem] font-semibold">Waiting on you</h2>
      <ul className="flex flex-col divide-y">
        {o.waiting ? (
          <li className="flex flex-wrap items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{o.waiting.title} goes out {formatDateTime(o.waiting.at, prefs)}</p>
              <p className="text-micro text-muted-foreground">Scheduled · last chance to change it</p>
            </div>
            <Button asChild variant="outline" size="sm"><Link href={`/dashboard/strategist/${o.waiting.ideaId}`}>Check it</Link></Button>
          </li>
        ) : null}
        {unread > 0 ? (
          <li className="flex flex-wrap items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{unread === 1 ? "1 issue has" : `${unread} issues have`} not been read by Peakhour</p>
              <p className="text-micro text-muted-foreground">Reading finds the topics, the best lines and where to reuse them</p>
            </div>
            <PriceButton size="sm" price={unreadTotal ?? undefined} disabled={reading || unreadTotal === null || viewerNote !== null} title={viewerNote ?? (unreadTotal === null ? "No price is set for reading just now" : undefined)} onClick={() => setConfirm("untagged")}>
              {unread === 1 ? "Read 1 issue" : `Read ${unread} issues`}
            </PriceButton>
          </li>
        ) : null}
        {halfRead > 0 ? (
          <li className="flex flex-wrap items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{halfRead === 1 ? "1 issue was" : `${halfRead} issues were`} only half read</p>
              <p className="text-micro text-muted-foreground">Finish {halfRead === 1 ? "it" : "them"} without touching the other {rest}</p>
            </div>
            <PriceButton size="sm" variant="outline" price={halfTotal ?? undefined} disabled={reading || halfTotal === null || viewerNote !== null} title={viewerNote ?? (halfTotal === null ? "No price is set for reading just now" : undefined)} onClick={() => setConfirm("incomplete")}>
              {halfRead === 1 ? "Finish 1 issue" : `Finish ${halfRead} issues`}
            </PriceButton>
          </li>
        ) : null}
      </ul>
      {viewerNote ? <p className="text-micro text-muted-foreground">{viewerNote}</p> : null}
      <ConfirmAction
        open={confirm !== null}
        onOpenChange={(v) => { if (!v) setConfirm(null); }}
        title={confirm === "incomplete" ? `Finish ${halfRead} ${halfRead === 1 ? "issue" : "issues"} for ${halfTotal ?? 0} Peaks?` : `Read ${unread} ${unread === 1 ? "issue" : "issues"} for ${unreadTotal ?? 0} Peaks?`}
        what={`Peakhour reads each issue once, at ${each ?? 0} Peaks each. Your newsletters do not change and nothing is sent. An issue with no words to read is not charged.`}
        where="Follow it in Activity"
        cost={confirm === "incomplete" ? (halfTotal ?? undefined) : (unreadTotal ?? undefined)}
        confirmLabel={confirm === "incomplete" ? `Finish ${halfRead} ${halfRead === 1 ? "issue" : "issues"}` : `Read ${unread} ${unread === 1 ? "issue" : "issues"}`}
        cancelLabel="Not now"
        onConfirm={() => { if (confirm) onRead(confirm); }}
      />
    </section>
  );
}

function Figures({ o }: { o: NewsletterOverview }) {
  const { user } = useAuth();
  const prefs = user?.preferences ?? null;
  const l = o.latest;
  const rate = l ? openRateText(l.openRate) : null;
  return (
    <TileGrid>
      {l && l.readers !== null ? (
        <Tile label="Readers" value={countText(l.readers)} source="reached by your latest issue" />
      ) : (
        <Tile label="Readers" na="Not available yet: no issue has been counted by Beehiiv" />
      )}
      {l && rate !== null ? (
        <Tile label="Opened" value={rate} source={l.opened !== null ? `${countText(l.opened)} ${l.opened === 1 ? "person" : "people"} opened ${l.title}, sent ${formatDate(l.sentAt, prefs)}` : undefined} />
      ) : (
        <Tile label="Opened" na="Not available yet: no issue has been counted by Beehiiv" />
      )}
      <Tile label="Site visits" na={o.notAvailable.visits} />
      <Tile label="Leads" na={o.notAvailable.leads} />
      <Tile label="Sales" na={o.notAvailable.sales} />
    </TileGrid>
  );
}

function UseAgain({ issues, onReuse }: { issues: NewsletterOverview["useAgain"]; onReuse: (id: string) => void }) {
  const { user } = useAuth();
  const prefs = user?.preferences ?? null;
  if (issues.length === 0) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="nl-again">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="nl-again" className="font-display text-[0.9375rem] font-semibold">Use these again</h2>
        <span className="text-micro text-muted-foreground">best first</span>
      </div>
      <ul className="flex flex-col divide-y">
        {issues.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <Link href={`/dashboard/content/beehiiv/${i.id}`} className="text-sm font-medium hover:underline">{i.title}</Link>
              <p className="text-micro text-muted-foreground">{[i.sentAt ? formatDate(i.sentAt, prefs) : null, i.why].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="text-micro text-muted-foreground">Ad rating {i.adRating} of 10</span>
            <Button variant="outline" size="sm" onClick={() => onReuse(i.id)}>Reuse<span className="sr-only"> {i.title}</span></Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Settings() {
  return (
    <details className="rounded-lg border bg-card px-4 py-3">
      <summary className="cursor-pointer font-display text-[0.9375rem] font-semibold">Newsletter settings</summary>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Beehiiv</p>
          <p className="text-micro text-muted-foreground">Your reader list and sign-up form are managed in Beehiiv</p>
        </div>
        <Button asChild variant="outline" size="sm"><Link href="/dashboard/integrations">Manage connection</Link></Button>
      </div>
    </details>
  );
}
