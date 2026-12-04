"use client";

import { useAttention, type AttentionResponse } from "@/hooks/use-attention";
import { useHomeSummary, type HomeSummary } from "@/hooks/use-home-summary";
import { useNeedsOk, type NeedsOk } from "@/hooks/use-needs-ok";

/**
 * ONE hook for "Needs you" (Console redesign, rule E8). The header pill, Home and every pillar home read it.
 *
 * SOURCES TODAY (the Blueprint wants one endpoint, api row CB-2; until it lands this hook merges three):
 *  - GET /v1/home/summary `needsYou[]`: reconnects, failures and approvals per pillar (commerce, content, growth, support, presence).
 *    `support` is the Inbox pillar here. Content rows are replaced by the needs-ok list when that one is readable (same module, richer).
 *  - GET /v1/attention `alerts[]`: fixes (webhook health -> account, blocked scheduled posts -> content, Google listing changes -> presence).
 *    `x_mentions_unread` is a queue, so it goes to `alsoWaiting.comments`, not the count.
 *  - GET /v1/content/needs-ok (the content list the brief calls /v1/content/needs): drafts, reuse sets, news, web pages, Studio shortlist.
 *
 * WHAT IS MISSING (api rows CB-2/CB-3): no endpoint counts Inbox conversations, Leads or Google reviews waiting, so
 * `alsoWaiting.inbox`, `.leads` and `.googleReviews` are `null` (unknown, render "?" or hide, never 0). `alsoWaiting.comments`
 * only covers X mentions. Growth decisions and Commerce recommendations reach the count only through the summary rail.
 *
 * RULES: a failed read is `status: "error"` and `total: null` (rendered "?"), never 0 (E1). `total` is the sum of the
 * slices in `byPillar` (E8): decisions and fixes only, queues stay in `alsoWaiting`.
 */

export type Pillar = "content" | "studio" | "growth" | "commerce" | "presence" | "inbox" | "leads" | "website" | "account";

export const NEEDS_YOU_PILLARS: readonly Pillar[] = ["content", "studio", "growth", "commerce", "presence", "inbox", "leads", "website", "account"];

export interface NeedsYouItem {
  id: string;
  pillar: Pillar;
  /** A decision to make, or something broken to fix. */
  kind: "decision" | "fix";
  title: string;
  /** One line of detail, in the merchant's words. */
  meta?: string;
  /** Where the verb goes. */
  href: string;
  /** The verb on the button: Review, Reconnect, Approve... */
  verb: string;
}

export interface AlsoWaiting {
  inbox: number | null;
  leads: number | null;
  comments: number | null;
  googleReviews: number | null;
}

export interface NeedsYou {
  /** Sum of every slice; `null` when a source could not be read (show "?"). */
  total: number | null;
  byPillar: Record<Pillar, NeedsYouItem[]>;
  alsoWaiting: AlsoWaiting;
  status: "ok" | "error" | "loading";
  refetch: () => void;
}

const SUMMARY_PILLAR: Record<string, Pillar> = {
  commerce: "commerce",
  content: "content",
  growth: "growth",
  support: "inbox",
  presence: "presence",
};

const SUMMARY_VERB: Record<string, string> = { reconnect: "Reconnect", failed: "Fix", approve: "Review" };

const NEEDS_OK_PILLAR: Record<string, Pillar> = { studio_shortlist: "studio", web_pages: "website" };

export function emptyByPillar(): Record<Pillar, NeedsYouItem[]> {
  return Object.fromEntries(NEEDS_YOU_PILLARS.map((p) => [p, [] as NeedsYouItem[]])) as Record<Pillar, NeedsYouItem[]>;
}

interface Inputs {
  summary?: HomeSummary;
  summaryError?: boolean;
  attention?: AttentionResponse;
  attentionError?: boolean;
  needsOk?: NeedsOk;
  needsOkError?: boolean;
}

/** Pure merge of the three sources; exported for tests. */
export function buildNeedsYou(i: Inputs): Pick<NeedsYou, "total" | "byPillar" | "alsoWaiting" | "status"> {
  const byPillar = emptyByPillar();
  const loading = (!i.summary && !i.summaryError) || (!i.attention && !i.attentionError);
  const unreadable = !!i.summaryError || !!i.attentionError;
  const needsOkReadable = !!i.needsOk && !i.needsOkError;

  for (const r of i.summary?.needsYou ?? []) {
    const pillar = SUMMARY_PILLAR[r.pillar] ?? "account";
    // The needs-ok list replaces the summary's content rows when it is readable: same rows, with their own words.
    if (pillar === "content" && needsOkReadable && r.type === "approve") continue;
    byPillar[pillar].push({
      id: `summary:${r.type}:${r.refId}`,
      pillar,
      kind: r.type === "approve" ? "decision" : "fix",
      title: r.title,
      meta: r.channel || undefined,
      href: r.ctaHref,
      verb: SUMMARY_VERB[r.type] ?? "Review",
    });
  }

  if (needsOkReadable) {
    for (const g of i.needsOk!.sources) {
      if (!g.holdsWork) continue; // a suggestion is not a thing waiting on you
      const pillar = NEEDS_OK_PILLAR[g.source] ?? "content";
      for (const it of g.items) {
        byPillar[pillar].push({ id: `needs-ok:${it.source}:${it.id}`, pillar, kind: "decision", title: it.title, meta: it.why || undefined, href: it.href, verb: "Review" });
      }
    }
  }

  let comments: number | null = i.attentionError ? null : 0;
  for (const a of i.attention?.alerts ?? []) {
    if (a.kind === "x_mentions_unread") {
      comments = (comments ?? 0) + (a.count ?? 1);
      continue;
    }
    const pillar: Pillar = a.kind === "presence_listing" ? "presence" : a.kind === "scheduled_items_blocked" ? "content" : "account";
    byPillar[pillar].push({ id: `attention:${a.id}`, pillar, kind: "fix", title: a.title, meta: a.description || undefined, href: a.actionUrl, verb: a.actionLabel || "Fix" });
  }

  const total = unreadable ? null : NEEDS_YOU_PILLARS.reduce((n, p) => n + byPillar[p].length, 0);
  return {
    total,
    byPillar,
    alsoWaiting: { inbox: null, leads: null, comments, googleReviews: null },
    status: unreadable ? "error" : loading ? "loading" : "ok",
  };
}

/** See the file comment. `refetch` retries every source. */
export function useNeedsYou(): NeedsYou {
  const summary = useHomeSummary();
  const attention = useAttention();
  const needsOk = useNeedsOk();
  const built = buildNeedsYou({
    summary: summary.data,
    summaryError: summary.isError,
    attention: attention.data,
    attentionError: attention.isError,
    needsOk: needsOk.data,
    needsOkError: needsOk.isError,
  });
  return {
    ...built,
    refetch: () => {
      void summary.refetch();
      void attention.refetch();
      void needsOk.refetch();
    },
  };
}
