"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { EmptyState, ErrorState, LoadingState, PriceButton, Toolbar } from "@/components/console";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { PageIntro } from "@/components/dashboard/page-intro";
import { FeatureGate } from "@/components/upgrade/feature-gate";
import { UpgradeButton } from "@/components/upgrade/upgrade-button";
import { useUrlParam } from "@/hooks/use-url-param";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { PlanTabs } from "../_components/plan-tabs";
import { listSources } from "./api";
import { AddSourceBox } from "./components/add-source-box";
import { NeedsYouCard } from "./components/needs-you-card";
import { SourceRow } from "./components/source-row";
import { SuggestionRow } from "./components/suggestion-row";
import { UsedMostCard } from "./components/used-most-card";
import { loadReason } from "./lib/load-reason";
import { FILTERS, bucketOf, matchesQuery, needsYou, parseFilter, roleOf, type SourceFilter } from "./lib/source-view";
import type { TrustedSource } from "./types";

/**
 * Plan > Sources: the sites, accounts and files Peakhour reads before it writes. Needs you first (a source that stopped, with its fix on the button, then suggestions),
 * then the list by what each source is for, with "Add a source" beside it. Behind the `content.trusted_sources` feature.
 */

const FEATURE_KEY = "content.trusted_sources";
const FEATURE_NAME = "Adding your own sources";
const FEATURE_TAGLINE = "Peakhour still writes from its general sources and your store. Add the sites, feeds, channels and files your customers trust, and drafts will sound more like your trade.";
/** The list endpoint's ceiling: a business past it sees a note, never a silent cut. */
const LIST_LIMIT = 200;

export default function SourcesPage() {
  return (
    <FeatureGate feature={FEATURE_KEY} featureName={FEATURE_NAME} featureTagline={FEATURE_TAGLINE} mode="hide" fallback={<NotInPlan />}>
      {/* useSearchParams (the ?source= link from the emails) needs a Suspense boundary. */}
      <Suspense fallback={null}>
        <Sources />
      </Suspense>
    </FeatureGate>
  );
}

function Sources() {
  const q = useQuery({ queryKey: ["trusted-sources", { limit: LIST_LIMIT }], queryFn: () => listSources({ limit: LIST_LIMIT }), retry: false, staleTime: 30_000 });
  const rows = useMemo<TrustedSource[]>(() => q.data?.rows ?? [], [q.data]);
  // "Read 5 minutes ago" and "stopped 2 days ago" must keep moving while the page stays open: the clock ticks once a minute, and a fresh load reads it again.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (q.dataUpdatedAt) setNow(new Date());
  }, [q.dataUpdatedAt]);
  const abilities = useRoleAbilities();
  const canChange = abilities.canEdit !== false;

  const [showParam, setShow] = useUrlParam("show", "use");
  const filter = parseFilter(showParam);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const addRef = useRef<HTMLTextAreaElement | null>(null);
  const focusAdd = () => {
    addRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    addRef.current?.focus();
  };

  // ?add=1 (the old Add source link) lands on the add box
  const params = useSearchParams();
  const wantsAdd = params.get("add") === "1";
  const addDone = useRef(false);
  // the box is on the page from the first paint (it does not wait for the list), so the cursor goes there as soon as the box is mounted: not when the list finishes loading
  useEffect(() => {
    if (wantsAdd && !addDone.current && addRef.current) {
      addDone.current = true;
      focusAdd();
    }
  }, [wantsAdd, canChange]);

  // ?source=<id> (the emails link here): open the list the source is in, scroll to it and mark it. Once per link.
  const focusId = params.get("source");
  const focusRow = focusId ? rows.find((r) => r._id === focusId) : undefined;
  const focusKey = focusRow?._id;
  const focusFilter = focusRow ? FILTERS.find((f) => f.status === focusRow.status)?.key : undefined;
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!focusKey || !focusFilter) return;
    if (scrolledFor.current === focusKey) return;
    if (filter !== focusFilter && !(focusRow && needsYou([focusRow], now).broken.length)) {
      setShow(focusFilter);
      return;
    }
    const el = document.getElementById(`source-${focusKey}`) ?? document.getElementById(`needs-${focusKey}`);
    if (!el) return;
    scrolledFor.current = focusKey;
    el.scrollIntoView?.({ block: "center", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per linked source
  }, [focusKey, focusFilter, filter]);

  const buckets = useMemo(() => bucketOf(rows), [rows]);
  const needs = useMemo(() => needsYou(rows, now), [rows, now]);
  const seeSuggested = () => setShow("suggested");

  const body = q.isPending ? (
    <LoadingState shape="list" label="Loading your sources" />
  ) : q.isError ? (
    <ErrorState what="your sources" reason={loadReason(q.error)} onRetry={() => void q.refetch()} />
  ) : rows.length === 0 ? (
    <EmptyState title="No sources of your own yet" text="Peakhour is using its general sources. Add 5 to 10 that your customers trust, and drafts will sound more like your trade." action={canChange ? <PriceButton size="sm" price={0} onClick={focusAdd}>Add a source</PriceButton> : undefined} />
  ) : (
    <div className="flex flex-col gap-4" aria-busy={q.isFetching}>
      <NeedsYouCard broken={needs.broken} suggested={needs.suggested} canChange={canChange} focusId={focusId} onSeeSuggested={seeSuggested} />
      <Toolbar
        chips={FILTERS.map((f) => ({ key: f.key, label: f.label, count: buckets[f.key].length }))}
        value={filter}
        onChange={(k) => setShow(k as SourceFilter)}
        search={{ value: query, onChange: setQuery, placeholder: "Search by name or address…" }}
      />
      <List filter={filter} rows={buckets[filter]} query={query} total={buckets[filter].length} now={now} canChange={canChange} focusId={focusId} editing={editing} setEditing={setEditing} />
      {q.data && rows.length >= LIST_LIMIT ? <p className="text-xs text-muted-foreground">Showing the first {LIST_LIMIT} sources.</p> : null}
    </div>
  );

  return (
    <PageShell>
      <PageHeader
        title="Plan"
        description="The sites, accounts and files Peakhour reads before it writes for you."
        actions={canChange ? <PriceButton price={0} onClick={focusAdd}>Add a source</PriceButton> : undefined}
      />
      <PlanTabs />
      <PageIntro id="sources" />
      {!canChange ? (
        <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
          <b>You can see sources, not change them.</b> Ask an editor, admin or owner.
        </p>
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">{body}</div>
        <div className="flex flex-col gap-4">
          {canChange ? <AddSourceBox inputRef={addRef} onSeeSuggested={seeSuggested} /> : null}
          {q.isSuccess ? <UsedMostCard rows={rows} /> : null}
        </div>
      </div>
    </PageShell>
  );
}

const EMPTY: Record<SourceFilter, { title: string; text: string }> = {
  use: { title: "Nothing in use", text: "Add a source, or turn back on one that is paused." },
  suggested: { title: "No suggestions right now", text: "Peakhour suggests sources as you post more." },
  paused: { title: "Nothing is paused", text: "A source you pause waits here until you turn it back on." },
  turned_down: { title: "Nothing turned down", text: "A suggestion you say no to waits here, and you can bring it back." },
};
const NAMES: Record<SourceFilter, string> = { use: "in use", suggested: "suggested", paused: "paused", turned_down: "that you turned down" };

function List({ filter, rows, query, total, now, canChange, focusId, editing, setEditing }: { filter: SourceFilter; rows: TrustedSource[]; query: string; total: number; now: Date; canChange: boolean; focusId: string | null; editing: string | null; setEditing: (id: string | null) => void }) {
  const shown = rows.filter((r) => matchesQuery(r, query));
  if (shown.length === 0) {
    return query.trim() && total > 0 ? (
      <EmptyState title="Nothing matches" text={`No source ${NAMES[filter]} has that name. Clear the search to see all ${total}.`} />
    ) : (
      <EmptyState title={EMPTY[filter].title} text={EMPTY[filter].text} />
    );
  }
  const row = (r: TrustedSource) => <SourceRow key={r._id} source={r} now={now} highlighted={focusId === r._id} editing={editing === r._id} onEdit={(open) => setEditing(open ? r._id : null)} canChange={canChange} />;
  if (filter === "use") {
    const news = shown.filter((r) => roleOf(r) === "news");
    const own = shown.filter((r) => roleOf(r) === "own");
    return (
      <>
        {news.length > 0 ? (
          <Group title="News" right={<>{news.length} · feeds your <Link href="/dashboard/content/plan/news" className="underline underline-offset-2">News</Link> tab</>}>
            {news.map(row)}
          </Group>
        ) : null}
        {own.length > 0 ? <Group title="Your own words and people you follow" right={own.length}>{own.map(row)}</Group> : null}
      </>
    );
  }
  const title = FILTERS.find((f) => f.key === filter)!.label;
  return (
    <Group title={title} right={shown.length}>
      {filter === "suggested" ? shown.map((r) => <SuggestionRow key={r._id} source={r} canChange={canChange} highlighted={focusId === r._id} idPrefix="source" />) : shown.map(row)}
    </Group>
  );
}

function Group({ title, right, children }: { title: string; right: React.ReactNode; children: React.ReactNode }) {
  const id = `group-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 id={id} className="font-display text-base font-semibold">{title}</h2>
        <span className="text-sm text-muted-foreground">{right}</span>
      </div>
      {children}
    </section>
  );
}

function NotInPlan() {
  return (
    <PageShell>
      <PageHeader title="Plan" description="The sites, accounts and files Peakhour reads before it writes for you." />
      <PlanTabs />
      <EmptyState
        title="Adding your own sources is not in your subscription yet"
        text="Peakhour still writes from its general sources and your store."
        action={
          <UpgradeButton featureKey={FEATURE_KEY} featureName={FEATURE_NAME} featureTagline={FEATURE_TAGLINE}>
            <Sparkles aria-hidden className="size-3.5" /> Tell me when I can use it
          </UpgradeButton>
        }
      />
    </PageShell>
  );
}
