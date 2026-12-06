"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ErrorState, EmptyState, LoadingState } from "@/components/console/page-states";
import { ItemList } from "@/components/inbox/conversation-list";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useWindow } from "@/components/console/window-picker";
import { AdminLink } from "@/components/commerce/demand-insights";
import { Card, CardContent } from "@/components/ui/card";
import { useInsightDismissal, useInsights } from "@/hooks/use-insights";
import { useCommerceStores } from "@/hooks/use-commerce-stores";
import { useNavIntent } from "@/hooks/use-nav-intent";
import { ASK_CHIPS, askChipCount, askChipFromParam, topicMatches, topicsForChip, trendPill } from "@/lib/asks";
import {
  CAUSE_LABEL,
  actionFor,
  canDismiss,
  conversationsHref,
  conversationsLinkable,
  expiredNote,
  impactLine,
  insightsState,
  knowledgeGapsRow,
  secondActionFor,
  shopOf,
  surfacesLine,
  type Insight,
  type InsightsResponse,
} from "@/lib/insights";

/**
 * Inbox › What customers ask about (T2 with a T3 window): a queue of topics the assistant's conversations keep raising, from the api's
 * insights read (`GET /v1/insights`, windowed by the page's picker). Each topic has one way to answer it (the api's next step: add an answer
 * on Knowledge, or fix the product page in the store's admin), or "Not now". No customer's message is shown; the api's wording is normalised.
 */
export function AsksView() {
  const w = useWindow();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const chip = askChipFromParam(params.get("chip"));
  const [search, setSearch] = useState("");
  const q = useInsights(w.days);
  const stores = useCommerceStores();
  const state = insightsState(q);
  const shop = shopOf(stores.data);

  function pickChip(next: string) {
    const p = new URLSearchParams(params.toString());
    p.set("chip", next);
    p.delete("item");
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }

  if (state.kind === "loading") return <LoadingState shape="split" label="Loading what customers ask about" />;
  if (state.kind === "waiting") return null;
  if (state.kind === "error") return <ErrorState what="what customers ask about" reason="This is a problem loading the list, not a sign that nobody asked anything." onRetry={() => void q.refetch()} />;
  if (state.kind === "no-assistant")
    return (
      <EmptyState
        title="Your assistant isn't set up yet"
        text="Once your assistant is chatting with customers, the questions they keep asking show up here."
        action={<Button asChild size="sm"><Link href="/dashboard/commerce/assistant">Set up your assistant</Link></Button>}
      />
    );
  if (state.kind === "empty")
    return <EmptyState title="Nothing to answer yet" text="Topics appear once several customers raise the same thing." />;

  const data = state.data;
  const topics = topicsForChip(data.items, chip).filter((i) => topicMatches(i, search));
  const gaps = chip === "needs" ? knowledgeGapsRow(data) : null;
  return (
    <div className="flex flex-col gap-3.5">
      <Toolbar
        chips={ASK_CHIPS.map((c) => ({ key: c.key, label: c.label, count: askChipCount(data.items, c.key, data.needsAction) }))}
        value={chip}
        onChange={pickChip}
        search={{ value: search, onChange: setSearch, placeholder: "Search topics…" }}
      />
      {gaps && <KnowledgeGapsRow label={gaps.label} href={gaps.href} />}
      {topics.length === 0 ? (
        <EmptyState title={search ? "No topic matches that search" : EMPTY_TITLE[chip]} text={search ? undefined : EMPTY_TEXT[chip]} />
      ) : (
        <TopicQueue topics={topics} data={data} shop={shop} />
      )}
      {data.assistantMistakes?.line && <p className="text-micro text-muted-foreground">{data.assistantMistakes.line}</p>}
    </div>
  );
}

/** The topics as a ui-sdk Listbox beside the open topic; the open one is kept in `?item=` and the first is open when none is named. */
function TopicQueue({ topics, data, shop }: { topics: Insight[]; data: InsightsResponse; shop: string | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const wanted = params.get("item");
  const open = topics.find((t) => t.key === wanted) ?? topics[0];
  const pick = useCallback(
    (key: string) => {
      const p = new URLSearchParams(params.toString());
      p.set("item", key);
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    },
    [params, router, pathname],
  );
  const renderItem = useCallback((t: Insight) => <TopicRow topic={t} />, []);
  return (
    <div data-slot="queue-split" className="grid items-start gap-3.5 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div data-slot="queue-list" className="min-w-0">
        <ItemList items={topics} itemKey={(t) => t.key} itemLabel={(t) => t.title} ariaLabel="Topics" selected={open?.key ?? null} onSelect={pick} renderItem={renderItem} />
      </div>
      <div data-slot="queue-detail" className="flex min-w-0 flex-col gap-3">
        {open && <TopicDetail topic={open} data={data} shop={shop} />}
      </div>
    </div>
  );
}

const EMPTY_TITLE = {
  needs: "Nothing needs an answer",
  rising: "Nothing is rising",
  answered: "No answered topics yet",
  not_now: "Nothing set aside",
} as const;
const EMPTY_TEXT = {
  needs: "Topics appear here once several customers raise the same thing and the assistant could not answer it.",
  rising: "Topics customers ask about more than before appear here.",
  answered: "A topic moves here once you add an answer or fix the page.",
  not_now: "Topics you set aside with Not now wait here, and come back by themselves if they are asked twice as often.",
} as const;

/** The ONE row for questions the assistant could not answer: the api's count, opening Knowledge, where they are answered and dismissed. No Dismiss here. */
function KnowledgeGapsRow({ label, href }: { label: string; href: string }) {
  const intent = useNavIntent();
  return (
    <Card data-insights="knowledge-gaps">
      <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
        <p className="font-medium">{label}</p>
        <Button size="sm" asChild>
          <Link href={href} {...intent(href)}>Answer on Knowledge</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function TopicRow({ topic }: { topic: Insight }) {
  const pill = trendPill(topic.trend);
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex items-start justify-between gap-2">
        <span className="font-medium">{topic.title}</span>
        <StatusPill tone={pill.tone}>{pill.text}</StatusPill>
      </span>
      <span className="text-xs text-muted-foreground">{topic.count === 1 ? "Asked once" : `Asked ${topic.count} times`}</span>
    </span>
  );
}

function TopicDetail({ topic, data, shop }: { topic: Insight; data: InsightsResponse; shop: string | null }) {
  const dismissal = useInsightDismissal();
  const intent = useNavIntent();
  const pill = trendPill(topic.trend);
  const primary = actionFor(topic, shop);
  const second = secondActionFor(topic, shop);
  const where = surfacesLine(topic.surfaces);
  const convo = conversationsLinkable(topic);
  const convoHref = conversationsHref(topic.key);
  const aged = convo.reason ? null : expiredNote(topic.evidence.expired);
  const open = topic.status === "open";
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{topic.title}</h2>
        <StatusPill tone={pill.tone}>{pill.text}</StatusPill>
        {topic.priority?.blocked && <StatusPill tone="crit">A customer left after this</StatusPill>}
        <span className="ml-auto text-sm text-muted-foreground">{impactLine(topic, data.windowDays)}</span>
      </div>
      <dl className="divide-y text-sm">
        {topic.summary && <Row label="What customers asked">{topic.summary}</Row>}
        <Row label="Why it matters">
          {topic.cause && typeof topic.cause.reason === "string" ? `${CAUSE_LABEL[topic.cause.kind] ?? "Cause"}. ${topic.cause.reason.replace(/\.?\s*$/, ".")}` : topic.why}
        </Row>
        {where && <Row label="Where they asked">{where}</Row>}
        {topic.closedNote && <Row label="What changed">{topic.closedNote}</Row>}
        {open && (
          <Row label="What to do">
            {topic.nextStep.label}
            {topic.nextStep.where ? ` ${topic.nextStep.where}` : ""}
          </Row>
        )}
      </dl>
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        {open && primary.kind === "link" && !primary.external && (
          <Button asChild size="sm"><Link href={primary.href} {...intent(primary.href)}>{primary.label}</Link></Button>
        )}
        {open && primary.kind === "link" && primary.external && (
          <Button asChild size="sm"><span><AdminLink href={primary.href}>{primary.label}</AdminLink></span></Button>
        )}
        {open && primary.kind === "conversations" && convo.linkable && (
          <Button asChild size="sm"><Link href={primary.href} {...intent(primary.href)}>{primary.label}</Link></Button>
        )}
        {open && second.kind === "link" && (
          <Button asChild size="sm" variant="outline">
            {second.external ? <span><AdminLink href={second.href}>{second.label}</AdminLink></span> : <Link href={second.href}>{second.label}</Link>}
          </Button>
        )}
        {primary.kind !== "conversations" && convo.linkable && (
          <Button asChild size="sm" variant="outline"><Link href={convoHref} {...intent(convoHref)}>See conversations</Link></Button>
        )}
        {open && canDismiss(topic) && (
          <Button size="sm" variant="ghost" disabled={dismissal.isPending} onClick={() => dismissal.mutate({ key: topic.key })}>Not now</Button>
        )}
        {topic.status === "dismissed" && (
          <Button size="sm" variant="outline" disabled={dismissal.isPending} onClick={() => dismissal.mutate({ key: topic.key, restore: true })}>Bring it back</Button>
        )}
      </div>
      {!convo.linkable && convo.reason && <p className="px-4 pb-3 text-xs text-muted-foreground">{convo.reason}</p>}
      {aged && <p className="px-4 pb-3 text-xs text-muted-foreground">{aged}</p>}
      {dismissal.isError && <p role="alert" className="px-4 pb-3 text-sm text-destructive-on-tint">That did not save. Try again.</p>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-2.5">
      <dt className="text-micro text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
