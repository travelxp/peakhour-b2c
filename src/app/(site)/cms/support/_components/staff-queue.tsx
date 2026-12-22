"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { useStaffList } from "@/hooks/use-support";
import { ApiError } from "@/lib/api";
import type { StaffTicketItem } from "@/lib/api/support";
import { queryViewState } from "@/lib/query-view-state";
import { KIND_FILTERS, parseKind, waitCell } from "@/lib/support/staff-view";
import { parseStaffTab } from "@/lib/support/view";
import { kindWords, statusWords, urgencyWords } from "@/lib/support/words";
import { StaffPane } from "./staff-pane";

const EMPTY: Record<string, { title: string; text: string }> = {
  open: { title: "Nothing open", text: "Every ticket in this list has an answer." },
  mine: { title: "Nothing is given to you", text: "Press Take it on a ticket to work on it." },
  waiting: { title: "Nobody is being waited on", text: "Tickets where we asked the customer something show here." },
  done: { title: "Nothing done yet", text: "Finished tickets show here, newest first." },
};

/**
 * The staff queue (T2) on the CMS surface: every business's tickets, urgent and longest waiting first. Staff routes need a CMS
 * sign-in with the support role (the api checks it), which is why this page is here and not inside the Console.
 * The chip, the kind and the open ticket live in the address (?tab=, ?kind=, ?ticket=).
 */
export function StaffQueue() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const tab = parseStaffTab(params?.get("tab"));
  const kind = parseKind(params?.get("kind"));
  const ticket = params?.get("ticket") ?? null;

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const query = useStaffList({ tab, q, category: kind });
  const view = queryViewState(query);
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const counts = query.data?.pages[0]?.counts;

  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") p.delete(k);
        else p.set(k, v);
      }
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  if (query.error instanceof ApiError && !query.data) {
    // A Console session reaching the CMS is told to sign in to the CMS; a CMS sign-in without the role is told to ask for it.
    if (query.error.code === "CMS_AUTH_REQUIRED") {
      return (
        <EmptyState
          title="Sign in to the CMS to see the queue"
          text="This page needs a CMS sign-in, not a Console one."
          action={
            <Button asChild size="sm">
              <Link href="/auth?next=/cms/support">Sign in to the CMS</Link>
            </Button>
          }
        />
      );
    }
    if (query.error.code === "NO_CMS_ACCESS" || query.error.code === "FORBIDDEN" || query.error.status === 403) {
      return <EmptyState title="This view is for Peakhour staff" text="Your sign-in doesn't have the support role. Ask a CMS superadmin to give it to you." />;
    }
  }

  const chips = [
    { key: "open", label: "Open", count: counts?.open },
    { key: "mine", label: "Mine", count: counts?.mine },
    { key: "waiting", label: "Waiting on customer", count: counts?.waiting },
    { key: "done", label: "Done", count: counts?.done },
  ];
  const filtering = q !== "" || kind !== "";
  const empty = filtering ? { title: "No tickets match", text: "Nothing in this list fits the search or the kind." } : EMPTY[tab];

  return (
    <div className="space-y-3.5">
      <Toolbar
        chips={chips}
        value={tab}
        onChange={(k) => setParams({ tab: k === "open" ? null : k, ticket: null })}
        search={{ value: search, onChange: setSearch, placeholder: "Search tickets, businesses, people…" }}
        moreFilters={
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Kind</legend>
            <div className="flex flex-wrap gap-1.5">
              {KIND_FILTERS.map((k) => (
                <button
                  key={k.key || "any"}
                  type="button"
                  aria-pressed={kind === k.key}
                  onClick={() => setParams({ kind: k.key || null, ticket: null })}
                  className={`rounded-full border px-2.5 py-0.5 text-sm ${kind === k.key ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </fieldset>
        }
      />
      {kind !== "" && (
        <p className="text-sm text-muted-foreground">
          Showing {kindWords(kind).toLowerCase()} tickets only.{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => setParams({ kind: null })}>
            Show every kind
          </button>
        </p>
      )}

      {view === "loading" ? (
        <LoadingState shape="split" label="Loading the queue" />
      ) : view === "offline" ? (
        <ErrorState report={false} what="the queue" reason="You look to be offline." />
      ) : view === "error" ? (
        <ErrorState report={false} what="the queue" onRetry={() => void query.refetch()} />
      ) : (
        <QueueSplit<StaffTicketItem>
          items={items}
          itemKey={(t) => t._id}
          itemParam="ticket"
          selectedKey={ticket}
          selectFirst={ticket === null}
          listLabel="Tickets from customers"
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
            const u = urgencyWords(t.urgency);
            const s = statusWords(t.status, "staff");
            const wait = waitCell(t);
            return (
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{t.title}</span>
                  <span className={`shrink-0 text-micro ${wait.late ? "font-semibold text-destructive-on-tint" : "text-muted-foreground"}`}>
                    {wait.text}
                    {wait.late && <span className="sr-only"> (past its reply time)</span>}
                  </span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-muted-foreground">
                  <StatusPill tone={u.tone}>{u.label}</StatusPill>
                  <StatusPill tone={s.tone}>{s.label}</StatusPill>
                  <span>
                    {t.businessName} · {kindWords(t.category)}
                  </span>
                </span>
              </span>
            );
          }}
          renderDetail={(t) => <StaffPane key={t._id} id={t._id} onBack={() => setParams({ ticket: null })} />}
          renderUnlisted={(id) => <StaffPane key={id} id={id} onBack={() => setParams({ ticket: null })} />}
          placeholder={null}
        />
      )}
    </div>
  );
}
