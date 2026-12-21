"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { useLocale } from "@/hooks/use-locale";
import { SENTIMENT_CONFIG, label } from "@/lib/content-labels";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryError } from "@/components/dashboard/query-error";
import { Tile, TileGrid } from "@/components/console/tile";
import { EmptyState } from "@/components/console/page-states";
import dynamic from "next/dynamic";
import { queryViewState } from "@/lib/query-view-state";
import { channelName } from "@/lib/channel-catalogue";
import { countText, openRateText, percent, STAYS_USEFUL, cannotReadReason } from "@/lib/newsletter-view";
import { useIssueResults } from "@/lib/api/newsletter-page";
import { ReuseNext } from "./_components/reuse-next";

// the writing sheet is heavy and only opens on a press: its own chunk keeps this page light
const KindSelect = dynamic(() => import("../_components/kind-select").then((m) => m.KindSelect), { ssr: false, loading: () => <Skeleton className="h-7 w-36" /> });
const ReadAgain = dynamic(() => import("../_components/read-again").then((m) => m.ReadAgain), { ssr: false, loading: () => <Skeleton className="h-8 w-28" /> });
const RepurposeSheet = dynamic(() => import("@/components/repurpose/repurpose-sheet").then((m) => m.RepurposeSheet), {
  ssr: false,
  loading: () => <div role="status" className="fixed bottom-4 right-4 z-50 rounded-md border bg-card px-3 py-2 text-sm shadow-md">Opening the writing sheet…</div>,
});

interface FullArticle {
  _id: string;
  title: string;
  subtitle?: string;
  source: string;
  status: string;
  publishedAt: string;
  webUrl?: string;
  thumbnailUrl?: string;
  readingTimeMin?: number;
  unprocessable?: { code: string; message: string };
  tags: {
    taggedAt: string;
    confidence: number;
    sectors: { name: string; weight: number }[];
    subSectors: string[];
    companies: { name: string; normalizedName?: string; role: string; sentiment?: string; segment?: string; tier?: number }[];
    people: { name: string; title?: string; company?: string; role?: string }[];
    policyTags: { body: string; type?: string; impact?: string }[];
    geographies: { name: string; level?: string; role?: string }[];
    metrics: { name: string; value: string; direction?: string; timeframe?: string }[];
    contentFormat?: string;
    userOverriddenFormat?: boolean;
    contentType: string;
    contentTypeRationale?: string;
    sentiment: string;
    urgency?: number;
    shelfLife: string;
    audienceRelevance: { segment: string; relevance: number; whyRelevant?: string }[];
    adPotential: {
      score?: number;
      bestAngle?: string;
      bestHook?: string;
      bestStat?: string;
      whyGoodAd?: string;
      whyBadAd?: string;
    } | null;
    keywords: {
      primary?: string[];
      secondary?: string[];
      longTail?: string[];
      negative?: string[];
    } | null;
    relatedContentIds: string[];
    seriesName?: string;
  } | null;
}


const list = (v: string[] | undefined): string[] => (Array.isArray(v) ? v.filter(Boolean) : []);

function Card({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5" aria-labelledby={id}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={id} className="font-display text-[0.9375rem] font-semibold">{title}</h2>
        {note ? <span className="text-micro text-muted-foreground">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Bars({ rows }: { rows: Array<{ name: string; note?: string; value: number }> }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.name} className="flex flex-col gap-0.5">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0">{r.name}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{percent(r.value)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.name} ${percent(r.value)}`}>
            <div className="h-full rounded-full bg-primary" style={{ width: percent(r.value) }} />
          </div>
          {r.note ? <p className="text-micro text-muted-foreground">{r.note}</p> : null}
        </li>
      ))}
    </ul>
  );
}

const POST_WORD = { posted: "posted", scheduled: "scheduled", waiting: "waiting for your OK" } as const;

export default function IssuePage() {
  const params = useParams();
  const { formatDate } = useLocale();
  const id = params.id as string;
  const [sheetOpen, setSheetOpen] = useState(false);
  // the sheet is only built once it has been opened (its chunk loads then, with a visible "opening" note); the channels the page priced are what it ticks
  const [sheetEver, setSheetEver] = useState(false);
  const [sheetChannels, setSheetChannels] = useState<string[]>([]);
  const sheetSource = useMemo(() => ({ type: "draft" as const, draftId: id }), [id]);

  const articleQuery = useQuery({
    queryKey: ["newsletter-issue", id],
    queryFn: () => api.get<FullArticle>(`/v1/content/library/${id}`),
    enabled: !!id,
    // a missing issue is an answer, not a fault to retry
    retry: (n, err) => !(err instanceof ApiError && (err.status === 404 || err.status === 400)) && n < 2,
  });
  const results = useIssueResults(id);
  const article = articleQuery.data;
  const view = queryViewState(articleQuery);

  if (view === "loading") {
    return (
      <PageShell width="wide" aria-busy="true" aria-label="Opening the issue…">
        <Skeleton className="h-8 w-96" />
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
          <Skeleton className="h-64" />
        </div>
      </PageShell>
    );
  }
  if (view === "offline") {
    return (
      <PageShell width="wide">
        <Link href="/dashboard/content/beehiiv" className="text-sm text-muted-foreground hover:underline">← Newsletter</Link>
        <QueryError what="this issue" kind="offline" onRetry={() => void articleQuery.refetch()} className="my-16" />
      </PageShell>
    );
  }
  const notFound = articleQuery.error instanceof ApiError && (articleQuery.error.status === 404 || articleQuery.error.status === 400);
  if (view === "error" && notFound) {
    return (
      <PageShell width="wide">
        <Link href="/dashboard/content/beehiiv" className="text-sm text-muted-foreground hover:underline">← Newsletter</Link>
        <EmptyState title="We couldn't find this issue" text="It may have been removed from Beehiiv." action={<Button asChild variant="outline"><Link href="/dashboard/content/beehiiv">Back to Newsletter</Link></Button>} />
      </PageShell>
    );
  }
  if (view === "error" || !article) {
    return (
      <PageShell width="wide">
        <Link href="/dashboard/content/beehiiv" className="text-sm text-muted-foreground hover:underline">← Newsletter</Link>
        <QueryError what="this issue" onRetry={() => void articleQuery.refetch()} className="my-16" requestId={articleQuery.error instanceof ApiError ? articleQuery.error.requestId : undefined} />
      </PageShell>
    );
  }

  // an issue still "ingested" has not been read: a placeholder tag row (made when Kind was chosen first) is not a reading, so no rating and no paid reuse
  const t = article.status === "ingested" ? null : article.tags;
  const r = results.data;
  const rate = r ? openRateText(r.openRate) : null;
  const ad = t?.adPotential ?? null;
  const sectors = (t?.sectors ?? []).slice().sort((a, b) => b.weight - a.weight);
  const audience = (t?.audienceRelevance ?? []).slice().sort((a, b) => b.relevance - a.relevance);
  const kw = t?.keywords;
  const meta = [
    `Sent ${formatDate(article.publishedAt)}`,
    article.readingTimeMin ? `${article.readingTimeMin} minute read` : null,
    "from Beehiiv",
    t?.seriesName ? `part of “${t.seriesName}”` : null,
  ].filter(Boolean).join(" · ");
  const copyLine = async () => {
    const text = ad?.bestHook;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied the line.");
    } catch {
      toast.error("Couldn't copy it. Select the line and copy it by hand.");
    }
  };

  return (
    <TooltipProvider>
      <PageShell width="wide">
        <Link href="/dashboard/content/beehiiv" className="text-sm text-muted-foreground hover:underline">← Newsletter</Link>
        <PageHeader
          title={article.title}
          description={article.subtitle}
          actions={article.webUrl ? <Button asChild variant="outline"><a href={article.webUrl} target="_blank" rel="noopener noreferrer">Read it on the web<span className="sr-only"> (opens in a new tab)</span></a></Button> : undefined}
        />
        <p className="-mt-2 text-sm text-muted-foreground">{meta}</p>

        {article.unprocessable ? (
          <EmptyState
            title="This issue can't be read"
            text={`${cannotReadReason(article.unprocessable.code, article.unprocessable.message).replace(/^Can't be read: /, "")} You can still open it on the web.`}
          />
        ) : !t ? (
          <EmptyState title="Peakhour has not read this issue yet" text="It is read overnight, or you can read it now." action={<ReadAgain draftId={article._id} title={article.title} label="Read it now" variant="default" />} />
        ) : null}

        {/* how it did */}
        {results.isError ? (
          <QueryError what="how this issue did" onRetry={() => void results.refetch()} />
        ) : (
          <TileGrid>
            {results.isPending ? <Tile label="Opened" value="…" /> : rate !== null && r ? (
              <Tile label="Opened" value={rate} source={r.opened !== null && r.readers !== null ? `${countText(r.opened)} of ${countText(r.readers)} readers` : undefined} />
            ) : (
              <Tile label="Opened" na="Not available yet: Beehiiv has not counted this issue" />
            )}
            <Tile label="Site visits" na={r?.notAvailable.visits ?? "…"} />
            <Tile label="Leads" na={r?.notAvailable.leads ?? "…"} />
            <Tile label="Already reused" {...(r && r.reused.length > 0 ? { value: `${r.reused.length} ${r.reused.length === 1 ? "post" : "posts"}`, source: r.reused.slice(0, 3).map((p) => `${channelName(p.channel)}${p.at ? `, ${formatDate(p.at)}` : ""} (${POST_WORD[p.state]})`).join(" · ") } : r ? { na: "Not reused yet" } : { value: "…" })} />
          </TileGrid>
        )}

        {t ? (
          <>
            <ReuseNext
              draftId={article._id}
              reused={r?.reused ?? []}
              reuseState={results.isError ? "error" : results.isPending ? "loading" : "ready"}
              onRetryReuse={() => void results.refetch()}
              onWrite={(channels) => { setSheetChannels(channels); setSheetEver(true); setSheetOpen(true); }}
            />

            <div className="grid gap-3.5 md:grid-cols-2">
              {audience.length > 0 ? (
                <Card id="nl-for" title="Who it is for">
                  <Bars rows={audience.slice(0, 4).map((a) => ({ name: label(undefined, a.segment), note: a.whyRelevant, value: a.relevance }))} />
                </Card>
              ) : null}
              {sectors.length > 0 ? (
                <Card id="nl-covers" title="What it covers" note="Topics">
                  <Bars rows={sectors.slice(0, 5).map((s) => ({ name: label(undefined, s.name), value: s.weight }))} />
                  {t.subSectors.length > 0 || list(kw?.primary).length > 0 ? (
                    <p className="text-micro text-muted-foreground">Also: {[...t.subSectors, ...list(kw?.primary)].slice(0, 6).join(", ")}</p>
                  ) : null}
                </Card>
              ) : null}
            </div>

            {t.metrics.length > 0 ? (
              <Card id="nl-facts" title="Facts and numbers you can quote">
                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                  {t.metrics.map((m, i) => (
                    <div key={`${m.name}-${i}`} className="text-sm">
                      <dt className="text-muted-foreground">{m.name}{m.timeframe ? `, ${m.timeframe}` : ""}</dt>
                      <dd className="font-semibold">{m.direction === "down" ? "▼ " : m.direction === "up" ? "▲ " : ""}{m.value}</dd>
                    </div>
                  ))}
                </dl>
              </Card>
            ) : null}

            <details className="rounded-lg border bg-card px-4 py-3">
              <summary className="cursor-pointer font-display text-[0.9375rem] font-semibold">Names, places, rules and search words in this issue</summary>
              <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                {t.people.length > 0 ? <Group title="People" items={t.people.map((p) => [p.name, [p.title, p.company].filter(Boolean).join(", ")])} /> : null}
                {t.companies.length > 0 ? <Group title="Companies" items={t.companies.map((c) => [c.name, [c.role, c.sentiment].filter(Boolean).join(" · ")])} /> : null}
                {t.geographies.length > 0 ? <Group title="Places" items={t.geographies.map((g) => [g.name, g.level ?? ""])} /> : null}
                {t.policyTags.length > 0 ? <Group title="Rules and officials" items={t.policyTags.map((p) => [p.body, p.impact ?? ""])} /> : null}
                {list(kw?.primary).length > 0 ? <Group title="Main search words" items={list(kw?.primary).map((k) => [k, ""])} /> : null}
                {list(kw?.secondary).length > 0 ? <Group title="Other search words" items={list(kw?.secondary).map((k) => [k, ""])} /> : null}
                {list(kw?.longTail).length > 0 ? <Group title="Longer searches" items={list(kw?.longTail).map((k) => [k, ""])} /> : null}
              </div>
              <p className="mt-3 text-micro text-muted-foreground">A part with nothing in it is left out.</p>
            </details>

            <Card id="nl-ad" title="As an ad" note="Peakhour's guess, not a result from real ads">
              {typeof ad?.score === "number" ? (
                <>
                  <p className="font-display text-2xl font-semibold">{ad.score} of 10</p>
                  <dl className="grid gap-2 text-sm sm:grid-cols-2">
                    {ad.bestHook ? <div><dt className="text-muted-foreground">Best opening line</dt><dd>“{ad.bestHook}”</dd></div> : null}
                    {ad.bestAngle ? <div><dt className="text-muted-foreground">Best way to tell it</dt><dd>{ad.bestAngle}</dd></div> : null}
                    {ad.bestStat ? <div><dt className="text-muted-foreground">Number to show</dt><dd>{ad.bestStat}</dd></div> : null}
                    {ad.whyGoodAd ? <div><dt className="text-muted-foreground">Why it works</dt><dd>{ad.whyGoodAd}</dd></div> : null}
                    {ad.whyBadAd ? <div><dt className="text-muted-foreground">Watch out for</dt><dd>{ad.whyBadAd}</dd></div> : null}
                  </dl>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild><Link href="/dashboard/studio/new">Make an ad in Studio</Link></Button>
                    {ad.bestHook ? <Button variant="outline" onClick={() => void copyLine()}>Copy the line</Button> : null}
                    <span className="text-micro text-muted-foreground">Opening Studio is free. It shows the price before it makes anything.</span>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Not available: Peakhour gave this issue no ad rating{article.unprocessable ? `, because ${cannotReadReason(article.unprocessable.code, article.unprocessable.message).replace(/^Can't be read: /, "").replace(/\.$/, "").toLowerCase()}` : ""}.</p>
              )}
            </Card>

            <Card id="nl-read" title="How Peakhour read it">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1">
                  <dt className="text-muted-foreground">Kind</dt>
                  <dd><KindSelect draftId={article._id} title={article.title} current={t.contentFormat as never} pinned={t.userOverriddenFormat} /></dd>
                </div>
                <Fact label="About" value={t.contentType ? label(undefined, t.contentType) : "—"} />
                <Fact label="Tone" value={SENTIMENT_CONFIG[t.sentiment]?.label ?? label(undefined, t.sentiment)} />
                <Fact label="Stays useful" value={STAYS_USEFUL[t.shelfLife] ?? label(undefined, t.shelfLife)} />
                {typeof t.urgency === "number" ? <Fact label="How urgent" value={`${t.urgency} of 10`} /> : null}
                {typeof t.confidence === "number" ? <Fact label="How sure Peakhour is" value={percent(t.confidence)} /> : null}
                <Fact label="Read on" value={formatDate(t.taggedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} />
              </dl>
              <div className="flex flex-wrap items-center gap-2">
                <ReadAgain draftId={article._id} title={article.title} variant="outline" />
                <span className="text-micro text-muted-foreground">Reading it again keeps your choice of Kind.</span>
              </div>
            </Card>
          </>
        ) : null}
      </PageShell>
      {sheetEver ? <RepurposeSheet open={sheetOpen} onOpenChange={setSheetOpen} source={sheetSource} initialChannels={sheetChannels} /> : null}
    </TooltipProvider>
  );
}

function Fact({ label: l, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-muted-foreground">{l}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Group({ title, items }: { title: string; items: Array<[string, string]> }) {
  return (
    <div>
      <h3 className="mb-1 font-medium">{title}</h3>
      <ul className="space-y-0.5">
        {items.map(([name, extra], i) => (
          <li key={`${name}-${i}`}>{name}{extra ? <span className="text-muted-foreground"> · {extra}</span> : null}</li>
        ))}
      </ul>
    </div>
  );
}
