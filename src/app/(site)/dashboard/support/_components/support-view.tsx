"use client";

import { AllowedLooks } from "@/components/support-look/allowed-looks";
import { isLooking } from "@/lib/support-look";
import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useSupportList, useSupportSummary } from "@/hooks/use-support";
import { useLocale } from "@/hooks/use-locale";
import { openAsk, openFeedback } from "@/lib/dashboard-events";
import type { MerchantTab, TicketListItem } from "@/lib/api/support";
import { ApiError } from "@/lib/api";
import { queryViewState } from "@/lib/query-view-state";
import { hasRaisedByMe, parseMerchantTab, rowByline, waitingBannerText } from "@/lib/support/view";
import { doneWords, kindAndArea, statusWords } from "@/lib/support/words";
import { useAuth } from "@/providers/auth-provider";
import { TicketPane } from "./ticket-pane";

const EMPTY_TEXT: Record<MerchantTab, { title: string; text: string }> = {
  open: { title: "Nothing open", text: "Everything you sent is done." },
  done: { title: "Nothing in Done yet", text: "Tickets move here when we finish with them." },
  mine: { title: "You haven't raised a ticket", text: "Tickets you raise show here, with our answers." },
};

/**
 * Support, the merchant view (T2): this business's tickets and our answers. Everyone in the business sees the business's tickets
 * (billing and Peaks ones only the owner and admins, which the api enforces); members and viewers start on "Raised by me".
 * The open ticket and the chip live in the address (?ticket=, ?tab=), so a link from an email opens the same view.
 */
export function SupportView() {
  const { org, orgs } = useAuth();
  // Peakhour support looking at a merchant raised none of these tickets: every one they may see is under Open and Done
  const role = isLooking() ? null : (orgs.find((o) => o._id === org?._id)?.role ?? null);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const { formatDate } = useLocale();

  const tab = parseMerchantTab(params?.get("tab"), role);
  const ticket = params?.get("ticket") ?? null;
  const summary = useSupportSummary();
  const query = useSupportList(tab);
  const view = queryViewState(query);

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) p.delete(k);
        else p.set(k, v);
      }
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const counts = query.data?.pages[0]?.counts;
  const showRaiser = hasRaisedByMe(role);
  const waiting = summary.data?.waitingOnYou ?? 0;
  const waitingTicket = items.find((t) => t.status === "waiting" && t.mine) ?? null;
  const total = counts ? counts.open + counts.done : null;

  const chips = [
    { key: "open", label: "Open", count: counts?.open },
    { key: "done", label: "Done", count: counts?.done },
    ...(hasRaisedByMe(role) ? [{ key: "mine", label: "Raised by me", count: counts?.mine }] : []),
  ];

  let body: React.ReactNode;
  if (view === "loading") body = <LoadingState shape="split" label="Loading your tickets" />;
  else if (view === "offline") body = <ErrorState what="your tickets" reason="You look to be offline. They will load when the connection is back. Raising a new one works once you are back." />;
  else if (view === "error") {
    body = (
      <div className="space-y-2">
        <ErrorState what="your tickets" reason="Raising a new one still works." onRetry={() => void query.refetch()} requestId={query.error instanceof ApiError ? query.error.requestId : undefined} />
      </div>
    );
  } else if (total === 0 && ticket === null) {
    body = (
      <EmptyState
        title="Nothing here yet"
        text="When something isn't working, or you have a question or an idea, raise a ticket. You'll see our answers here."
        action={
          <span className="flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={() => openFeedback()}>
              Raise a ticket
            </Button>
            <Button size="sm" variant="outline" onClick={() => openAsk()}>
              Ask Peakhour first
            </Button>
          </span>
        }
      />
    );
  } else {
    const empty = EMPTY_TEXT[tab];
    body = (
      <>
        <QueueSplit<TicketListItem>
          items={items}
          itemKey={(t) => t._id}
          itemParam="ticket"
          selectedKey={ticket}
          selectFirst={ticket === null}
          listLabel="Tickets"
          listClassName={ticket ? "max-lg:hidden" : undefined}
          detailClassName={ticket ? undefined : "max-lg:hidden"}
          listHeader={items.length === 0 ? <EmptyState title={empty.title} text={empty.text} /> : null}
          listFooter={
            query.hasNextPage ? (
              <Button variant="outline" size="sm" className="mt-2 w-full" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                {query.isFetchingNextPage ? "Loading…" : "Show more"}
              </Button>
            ) : null
          }
          renderItem={(t) => {
            const s = t.status === "done" ? { label: doneWords(t.outcome), tone: statusWords("done").tone } : statusWords(t.status);
            const by = rowByline(t, showRaiser);
            return (
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                  <span className="shrink-0 text-micro text-muted-foreground">{formatDate(t.createdAt)}</span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-muted-foreground">
                  <StatusPill tone={s.tone}>{s.label}</StatusPill>
                  <span>
                    {kindAndArea(t.category, t.moduleLabel)}
                    {by ? ` · ${by}` : ""}
                  </span>
                </span>
              </span>
            );
          }}
          renderDetail={(t) => <TicketPane key={t._id} id={t._id} onBack={() => setParams({ ticket: null })} />}
          renderUnlisted={(id) => <TicketPane key={id} id={id} onBack={() => setParams({ ticket: null })} />}
          placeholder={null}
        />
        {hasRaisedByMe(role) && (
          <p className="text-sm text-muted-foreground">
            You see every ticket from this business, so nobody reports the same thing twice. Tickets about billing and Peaks are seen only by the owner and admins.
          </p>
        )}
      </>
    );
  }

  return (
    <div className="space-y-3.5">
      {waiting > 0 && view !== "error" && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border bg-brand-soft/40 px-3.5 py-2.5 text-sm">
          <span className="min-w-0 flex-1">
            <b>We asked you something.</b> {waitingBannerText(waiting, waitingTicket?.title ?? null)}
          </span>
          {waitingTicket && (
            <Button size="sm" onClick={() => setParams({ tab: "open", ticket: waitingTicket._id })}>
              Answer
            </Button>
          )}
        </div>
      )}
      {!isLooking() && <AllowedLooks />}
      {(view === "ready" && total !== 0) || ticket !== null ? (
        <Toolbar chips={chips.map((c) => ({ ...c, count: c.count }))} value={tab} onChange={(k) => setParams({ tab: k, ticket: null })} />
      ) : null}
      {body}
    </div>
  );
}
