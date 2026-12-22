"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/providers/auth-provider";
import {
  mandateFor,
  useDecideV2,
  useGrowthV2Decision,
  useGrowthV2Decisions,
  useGrowthV2Rules,
  useRecheckReviewV2,
  type DecideResponse,
  type DecisionAction,
  type DecisionsScreenData,
  type DecisionView,
  type GuardrailBlockView,
  type MandateView,
  type WaitingReviewView,
} from "@/lib/api/growth-v2";
import { PREVIEW_BUSINESS_NAME, PREVIEW_NOW } from "@/lib/growth-v2-fixtures";
import { decisionNotice, decisionStatusLine, decisionTab, DECISIONS_TAB_QUEUE, DECISIONS_TABS, isAnswerable, KIND_LABEL, moreFiltered, recheckNotice, type DecisionNotice, type DecisionsTab } from "@/lib/growth-v2-decisions";
import { formatDay, unitFor } from "@/lib/growth-v2-figure";
import { goalUnit } from "@/lib/growth-v2-goals";
import { cn } from "@/lib/utils";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { EmptyState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { Toolbar } from "@/components/console/toolbar";
import { channelName } from "@/lib/channel-catalogue";
import { PLATFORM_APPS } from "@/lib/growth-console";
import { AskSummit } from "./ask-summit";
import { DecisionAsk } from "./decision-ask";
import { DecisionCard } from "./decision-card";
import { PageHead } from "./page-head";
import { PageShell } from "@/components/dashboard/page-shell";
import { QueryBoundary } from "./query-boundary";
import { ReviewAdsButton, ReviewAdsNotice, useAdsReview } from "./review-ads-now";
import { ToneBadge } from "./tone";

const PREVIEW_NOTE = "Preview data: nothing is sent.";

const EMPTY: Record<DecisionsTab, { title: string; text: string }> = {
  waiting: { title: "Nothing is waiting on you", text: "Peakhour will list a proposal here the moment it has one." },
  approved: { title: "Nothing approved yet", text: "Changes you approve show here, with who approved them." },
  not_now: { title: "Nothing is parked", text: "A change you answer with Not now waits here, and nothing changes until you approve it." },
  by_peakhour: { title: "Nothing done by Peakhour yet", text: "What Peakhour did on its own, or closed because it ran out of time, shows here." },
  blocked: { title: "Nothing is blocked", text: "If a limit stops Peakhour from doing something, it shows here." },
};

/** What the person is told when an answer went through, from what the api said happened. */
function doneToast(action: DecisionAction, r: DecideResponse): string {
  switch (action) {
    case "approve":
      if (r.status === "applied") return (r.scheduled?.length ?? 0) > 0 ? "Approved. The first step is applied and the rest are scheduled." : "Approved and applied.";
      return "Approved.";
    case "hold":
      return "Not now. Nothing changes until you approve it.";
    case "reject":
      return "Rejected. Nothing changes.";
    case "undo":
      return "Undone.";
  }
}

/** Decisions (T2 work queue): every proposal, block and finished experiment in one queue, the detail beside it. */
export function DecisionsScreen() {
  const params = useSearchParams();
  const linkedItem = params?.get("item") ?? null;
  const urlTab = params?.get("tab") ?? null;
  const urlTabId = DECISIONS_TABS.find((t) => t.id === urlTab)?.id ?? null;
  // The tab a link opens: `?tab=` when it names one, else the tab the linked decision sits in (read by its id); a click on a chip always wins.
  const linkedDecision = useGrowthV2Decision(urlTabId ? null : linkedItem);
  const [picked, setPicked] = useState<DecisionsTab | null>(null);
  const tab: DecisionsTab = picked ?? urlTabId ?? (linkedDecision.data ? decisionTab(linkedDecision.data) : "waiting");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<MoreFilters>({ platform: null, kind: null });
  const query = useGrowthV2Decisions(DECISIONS_TAB_QUEUE[tab]);
  // The four counts come with the tab's own page, so the chips cannot disagree with the list; the last ones read stay while another tab loads.
  const read = query.data?.data.counts;
  const [counts, setCounts] = useState(read);
  if (read && read !== counts) setCounts(read);
  const rules = useGrowthV2Rules();
  const { business } = useAuth();
  const review = useAdsReview();
  const chips = DECISIONS_TABS.map((t) => {
    const n = counts?.[DECISIONS_TAB_QUEUE[t.id] as "waiting" | "approved" | "not_now" | "by_peakhour" | "blocked"];
    return { key: t.id, label: t.label, count: n };
  });
  return (
    <PageShell width="wide">
      <PageHead
        title="Decisions"
        description="Changes Peakhour wants to make to your ads. Nothing that spends more happens until you approve it."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/dashboard/settings/autonomy">What Peakhour may do alone</Link>
            </Button>
            <ReviewAdsButton review={review} />
          </>
        }
      />
      <ReviewAdsNotice review={review} />
      <Toolbar
        chips={chips}
        value={tab}
        onChange={(k) => setPicked(k as DecisionsTab)}
        search={{ value: search, onChange: setSearch, placeholder: "Search decisions" }}
        moreFilters={tab === "blocked" ? undefined : <MoreFiltersPanel value={filters} onChange={setFilters} />}
      />
      <QueryBoundary query={query} what="your decisions" shape="split">
        {(r) => (
          <Inbox
            key={tab}
            tab={tab}
            search={search}
            filters={filters}
            result={r}
            currency={mandateFor(rules.data, r.preview)?.currency ?? ""}
            unit={unitFor(mandateFor(rules.data, r.preview)?.outcome.kind)}
            mandate={mandateFor(rules.data, r.preview)}
            businessName={r.preview ? PREVIEW_BUSINESS_NAME : (business?.name ?? "your business")}
            onLoadMore={() => void query.fetchNextPage()}
            loadingMore={query.isFetchingNextPage}
            loadMoreFailed={query.isFetchNextPageError}
          />
        )}
      </QueryBoundary>
    </PageShell>
  );
}

/** The "More filters" choices: the channel a decision touches and its kind. `null` is any. */
export interface MoreFilters {
  platform: string | null;
  kind: string | null;
}

const SELECT = "w-full rounded-lg border bg-card px-2.5 py-1.5 text-sm";

function MoreFiltersPanel({ value, onChange }: { value: MoreFilters; onChange: (f: MoreFilters) => void }) {
  const set = (patch: Partial<MoreFilters>) => onChange({ ...value, ...patch });
  const on = value.platform !== null || value.kind !== null;
  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Channel</span>
        <select className={SELECT} value={value.platform ?? ""} onChange={(e) => set({ platform: e.target.value || null })}>
          <option value="">Any channel</option>
          {(Object.keys(PLATFORM_APPS) as Array<keyof typeof PLATFORM_APPS>).map((p) => (
            <option key={p} value={p}>
              {PLATFORM_APPS[p].label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Kind of change</span>
        <select className={SELECT} value={value.kind ?? ""} onChange={(e) => set({ kind: e.target.value || null })}>
          <option value="">Any kind</option>
          {[...new Set(Object.values(KIND_LABEL))].map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <Button variant="ghost" size="sm" className="justify-self-start" disabled={!on} onClick={() => onChange({ platform: null, kind: null })}>
        Clear filters
      </Button>
    </div>
  );
}

/** The app logos for a decision: the channels its operations touch. */
function decisionLogos(d: DecisionView): string[] {
  const set = new Set<string>();
  for (const op of d.ops) for (const l of PLATFORM_APPS[op.platform].logos) set.add(l);
  return [...set];
}

/** Rows the search leaves in: it matches the title, the summary and the channels' names. */
export function searchDecisions<T extends { title: string }>(items: T[], query: string, extra?: (t: T) => string): T[] {
  const q = query.trim().toLowerCase();
  return q === "" ? items : items.filter((i) => `${i.title} ${extra?.(i) ?? ""}`.toLowerCase().includes(q));
}

export function Inbox({
  tab,
  search = "",
  filters = { platform: null, kind: null },
  result,
  currency,
  unit,
  mandate,
  businessName: _businessName,
  onLoadMore,
  loadingMore,
  loadMoreFailed,
}: {
  tab: DecisionsTab;
  search?: string;
  filters?: MoreFilters;
  result: DecisionsScreenData;
  currency: string;
  unit: { one: string; many: string };
  /** PL-3: a decision's figures are counted in its own goal's unit; `unit` (the primary goal's) when it names none. */
  mandate?: Pick<MandateView, "goals" | "outcome">;
  businessName: string;
  onLoadMore?: () => void;
  loadingMore?: boolean;
  loadMoreFailed?: boolean;
}) {
  void _businessName;
  const preview = result.preview;
  const decisions = searchDecisions(moreFiltered(result.data.decisions, filters), search, (d) => `${d.summary} ${decisionLogos(d).join(" ")}`);
  const blocks = searchDecisions(result.data.blocks, search);
  const [notice, setNotice] = useState<{ id: string; action: DecisionAction; notice: DecisionNotice } | null>(null);
  // A lazy initial value, so the clock is not read during render, then a tick so "expires in" does not freeze on an open page.
  const [liveNow, setLiveNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setLiveNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const now = preview ? PREVIEW_NOW : liveNow;
  const decide = useDecideV2();
  // A link to one decision (`?item=`): when it is not among the rows read, it is fetched by its id and drawn on its own.
  const linked = useSearchParams()?.get("item") ?? null;

  const waiting = tab === "waiting" ? (result.data.waiting ?? []) : [];
  const isBlocked = tab === "blocked";

  const act = (d: DecisionView, action: DecisionAction, adAccountId?: string) => {
    const id = d.id;
    setNotice(null);
    decide.mutate(
      { id, action, adAccountId },
      {
        onSuccess: (r) => toast.success(doneToast(action, r)),
        // The refusal stays on the card as something to do; the queues refetch (the decision may have moved to held).
        onError: (e) => {
          const n = decisionNotice(e, action);
          setNotice({ id, action, notice: n });
          // The card can be gone by the time the refetch lands (answered elsewhere, expired): say it here too.
          toast.error(n.text);
        },
      },
    );
  };

  // The Blocked tab has no More filters: only the search can have emptied it.
  const detail = (d: DecisionView) => (
      <>
        <div className="rounded-lg border bg-card p-4">
          <DecisionCard
            key={d.id}
            decision={d}
            currency={currency}
            unit={mandate ? goalUnit(mandate, d.goalId) : unit}
            now={now}
            onAction={preview ? undefined : (action, adAccountId) => act(d, action, adAccountId)}
            actionsDisabled={preview ? PREVIEW_NOTE : undefined}
            pending={decide.isPending}
            notice={liveNotice(notice, d)}
          />
        </div>
        <DecisionAsk key={d.id} decisionId={d.id} disabled={preview ? PREVIEW_NOTE : undefined} />
        {isAnswerable(d) ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3.5">
            <div className="min-w-48 flex-1">
              <h3 className="font-display text-[0.9375rem] font-semibold">Want a second opinion?</h3>
              <p className="text-sm text-muted-foreground">Peakhour Summit reviews your question against your recent ads and writes up what it would change.</p>
            </div>
            <AskSummit />
          </div>
        ) : null}
      </>
  );

  const filtered = search.trim() !== "" || (!isBlocked && (filters.platform !== null || filters.kind !== null));
  const empty = (
    <EmptyState
      title={filtered ? "Nothing matches" : EMPTY[tab].title}
      text={filtered ? "No decision here matches the filters. Clear them to see the rest." : EMPTY[tab].text}
    />
  );

  const more = result.hasMore ? (
    <div className="grid gap-1.5">
      {loadMoreFailed ? <p role="alert" className="text-sm text-muted-foreground">Couldn&apos;t load more. Try again.</p> : null}
      <Button variant="outline" size="sm" className="w-full sm:w-auto" disabled={loadingMore} onClick={onLoadMore}>
        {loadingMore ? "Loading…" : "Show older"}
      </Button>
    </div>
  ) : null;

  return (
    <div className="grid gap-4">
      {waiting.length > 0 ? <WaitingForReview items={waiting} preview={preview} /> : null}
      {isBlocked ? (
        blocks.length === 0 ? (
          empty
        ) : (
          <QueueSplit
            listLabel="Blocked"
            items={blocks}
            itemKey={(b) => b.id}
            renderItem={(b) => (
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{b.title}</span>
                  <span className="text-micro text-muted-foreground">{formatDay(b.lastAt)}</span>
                </span>
                <span className="text-micro text-muted-foreground">Stopped by a limit</span>
              </span>
            )}
            renderDetail={(b) => <BlockDetail block={b} />}
          />
        )
      ) : decisions.length === 0 ? (
        empty
      ) : (
        <QueueSplit
          listLabel="Decisions"
          items={decisions}
          itemKey={(d) => d.id}
          renderItem={(d) => (
            <>
              <span aria-hidden className="mt-0.5 flex-none">
                <ChannelLogoStack channels={decisionLogos(d)} size={16} />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{d.title}</span>
                  <span className="whitespace-nowrap text-micro text-muted-foreground">{formatDay(d.createdAt)}</span>
                </span>
                <span className="line-clamp-2 text-micro text-muted-foreground">{[decisionLogos(d).map((l) => channelName(l)).join(" and "), decisionStatusLine(d), d.summary].filter((x) => x).join(" · ")}</span>
              </span>
            </>
          )}
          renderDetail={detail}
          selectFirst={!linked || decisions.some((d) => d.id === linked)}
          renderUnlisted={(id) => <UnlistedDecision id={id} detail={detail} />}
        />
      )}
      {more}
    </div>
  );
}

/**
 * Changes Peakhour Summit has not been able to review yet. They are not decisions: nothing is asked of the merchant, and the one
 * action re-runs the review once.
 */
function WaitingForReview({ items, preview }: { items: WaitingReviewView[]; preview: boolean }) {
  const recheck = useRecheckReviewV2();
  const [notice, setNotice] = useState<{ id: string; notice: DecisionNotice } | null>(null);
  const check = (w: WaitingReviewView) => {
    setNotice(null);
    recheck.mutate(
      { runId: w.runId, proposalId: w.proposalId },
      {
        onSuccess: (r) => {
          toast.success(r.outcome === "reviewed" ? "Reviewed. It is in your list to answer." : "Reviewed. It was closed, and nothing was changed on your account.");
        },
        onError: (e) => {
          const n = recheckNotice(e);
          setNotice({ id: w.id, notice: n });
          toast.error(n.text);
        },
      },
    );
  };
  return (
    <section aria-label="Waiting for review" className="grid gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone="warn" dot>
          Waiting for review
        </ToneBadge>
        <span className="text-xs text-muted-foreground">Not a decision: nothing is asked of you.</span>
      </div>
      <ul className="grid divide-y">
        {items.map((w) => (
          <li key={w.id} className="grid gap-2 py-3 first:pt-0 last:pb-0">
            <h3 className="text-sm font-semibold">{w.title}</h3>
            <p className="text-sm text-muted-foreground">{w.body}</p>
            <p className="text-xs text-muted-foreground">
              Waiting since {formatDay(w.waitingSince)}. If it still can&apos;t be reviewed by {formatDay(w.giveUpAt)}, it is set aside and your next weekly plan will look at it again.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={preview || recheck.isPending}
                title={preview ? PREVIEW_NOTE : undefined}
                onClick={() => check(w)}
              >
                {recheck.isPending && recheck.variables?.runId === w.runId && recheck.variables?.proposalId === w.proposalId ? "Checking…" : "Check it again now"}
              </Button>
            </div>
            {notice?.id === w.id ? (
              <p role="alert" className={cn("text-sm", notice.notice.tone === "bad" ? "text-destructive-on-tint" : "text-warning-on-tint")}>
                {notice.notice.text}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * A refusal stays on its card only while it is still about what the card shows: an answer's refusal while the decision
 * can still be answered (a refused approve sends it to held, which is still answerable), an undo's while it is applied.
 * Once the refetch shows the decision moved on (already answered, applied), the notice is stale and goes.
 */
function liveNotice(n: { id: string; action: DecisionAction; notice: DecisionNotice } | null, d: DecisionView): DecisionNotice | undefined {
  if (!n || n.id !== d.id) return undefined;
  return (n.action === "undo" ? d.status === "applied" : isAnswerable(d)) ? n.notice : undefined;
}

/** A guardrail block: what the engine was stopped from doing, in the api's words, and where to change the rule. */
function BlockDetail({ block }: { block: GuardrailBlockView }) {
  return (
    <article className="grid min-w-0 content-start gap-3">
      <div className="flex flex-wrap gap-2">
        <ToneBadge tone="warn" dot>
          Stopped by a limit
        </ToneBadge>
        {block.count > 1 ? <ToneBadge>{block.count} times</ToneBadge> : null}
      </div>
      <h2 className="text-balance text-lg font-semibold">{block.title}</h2>
      <p className="text-sm text-muted-foreground">{block.message}</p>
      <p className="text-xs text-muted-foreground">Last stopped on {formatDay(block.lastAt)}. Nothing was changed on the platform.</p>
      <div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/settings/autonomy">Change in Settings › Autonomy</Link>
        </Button>
      </div>
    </article>
  );
}

/** A linked decision that is not among the rows read (another page, another tab, a filter): fetched by its id and drawn with the same detail, so a link never lands on the wrong decision. */
function UnlistedDecision({ id, detail }: { id: string; detail: (d: DecisionView) => React.ReactNode }) {
  const q = useGrowthV2Decision(id);
  if (q.data) return <>{detail(q.data)}</>;
  if (q.isError) return <EmptyState title="That decision can't be found" text="It may have been removed. Pick one from the list." />;
  return <div aria-busy="true" className="h-40 animate-pulse rounded-lg border bg-muted/40" />;
}
