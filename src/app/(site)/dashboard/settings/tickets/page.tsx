"use client";

import { Suspense, useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useMyTickets, type FeedbackTicket } from "@/hooks/use-feedback";
import { useLocale } from "@/hooks/use-locale";
import { openFeedback } from "@/lib/dashboard-events";
import { queryViewState } from "@/lib/query-view-state";
import { TicketDetail } from "./_components/ticket-detail";
import { CATEGORY_KEYS, STATUS_FILTERS, categoryWords, filterTickets, parseCategory, parseStatusFilter, statusCounts, statusWords } from "./_lib/tickets-view";

/**
 * Settings > Support tickets (T2): the tickets this person sent from this business, with the team's updates.
 * The status filter, the kind filter and the open ticket live in the address (?status=, ?category=, ?item=), so a link opens the same view.
 */
export default function MyTicketsPage() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Support tickets"
        description="Bug reports and ideas you sent from this business, with where each one stands and what our team said."
        actions={<Button onClick={openFeedback}>Send feedback<span className="font-normal opacity-75"> · free</span></Button>}
      />
      <Suspense fallback={<LoadingState shape="split" label="Loading your tickets" />}>
        <TicketsBody />
      </Suspense>
    </PageShell>
  );
}

function TicketsBody() {
  const query = useMyTickets();
  const view = queryViewState(query);
  const tickets = query.data;
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const { formatDate } = useLocale();

  const status = parseStatusFilter(params?.get("status"));
  const category = parseCategory(params?.get("category"));
  const item = params?.get("item") ?? null;

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "all") p.delete(k);
        else p.set(k, v);
      }
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  if (view === "loading") return <LoadingState shape="split" label="Loading your tickets" />;
  if (view === "offline") return <ErrorState what="your tickets" reason="You look to be offline. They will load when the connection is back." />;
  if (view === "error") return <ErrorState what="your tickets" onRetry={() => void query.refetch()} />;
  if (!tickets || tickets.length === 0) {
    return (
      <EmptyState
        title="No tickets yet"
        text="This is where your bug reports and ideas show up, with their status. Nothing is open right now."
        action={<Button variant="outline" size="sm" onClick={openFeedback}>Send feedback</Button>}
      />
    );
  }

  const counts = statusCounts(tickets, category);
  const shown = filterTickets(tickets, status, category);
  const clearItem = () => setParams({ item: null });

  return (
    <div className="space-y-3.5">
      <Toolbar
        chips={STATUS_FILTERS.map((f) => ({ key: f.key, label: f.label, count: counts[f.key] }))}
        value={status}
        onChange={(k) => setParams({ status: k, item: null })}
        moreFilters={
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Kind</legend>
            <div className="flex flex-wrap gap-1.5">
              {[null, ...CATEGORY_KEYS].map((c) => (
                <button
                  key={c ?? "any"}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setParams({ category: c, item: null })}
                  className={`rounded-full border px-2.5 py-0.5 text-sm ${category === c ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
                >
                  {c === null ? "Any kind" : categoryWords(c).label}
                </button>
              ))}
            </div>
          </fieldset>
        }
      />
      {category !== null && (
        <p className="text-sm text-muted-foreground">
          Showing {categoryWords(category).label.toLowerCase()} tickets only.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => setParams({ category: null })}>Show every kind</button>
        </p>
      )}
      {shown.length === 0 && !item ? (
        <EmptyState
          title={status === "open" ? "No open tickets" : status === "done" ? "No finished tickets yet" : "No tickets of this kind"}
          text={status === "open" ? "Everything you sent is done. Choose All to see them." : "Choose All to see every ticket you sent."}
          action={<Button variant="outline" size="sm" onClick={() => setParams({ status: "all", category: null })}>Show all tickets</Button>}
        />
      ) : (
        <QueueSplit<FeedbackTicket>
          listLabel="Your tickets"
          items={shown}
          itemKey={(t) => t._id}
          selectFirst={!item}
          selectedKey={item}
          // phones: the list and the ticket take turns, so the list hides once one is open
          listClassName={item ? "max-lg:hidden" : undefined}
          detailClassName={item ? undefined : "max-lg:hidden"}
          renderItem={(t) => {
            const s = statusWords(t.status);
            const c = categoryWords(t.category);
            return (
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <b className="font-mono text-xs font-semibold">{t.ticketNumber}</b>
                  <StatusPill tone={s.tone}>{s.label}</StatusPill>
                  <span className="ml-auto text-micro text-muted-foreground">{formatDate(t.createdAt)}</span>
                </span>
                <span className="block truncate">{t.description}</span>
                <span className="mt-1 block"><StatusPill tone={c.tone}>{c.label}</StatusPill></span>
              </span>
            );
          }}
          renderDetail={(t) => <TicketDetail key={t._id} id={t._id} onBack={clearItem} onShowAll={() => setParams({ status: "all", category: null, item: null })} />}
          renderUnlisted={(id) => <TicketDetail key={id} id={id} onBack={clearItem} onShowAll={() => setParams({ status: "all", category: null, item: null })} />}
        />
      )}
    </div>
  );
}
