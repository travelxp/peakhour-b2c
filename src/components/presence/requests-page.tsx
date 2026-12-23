"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { ItemGone } from "@/components/console/item-gone";
import { QueueSplit } from "@/components/console/queue-split";
import { StatusPill } from "@/components/console/status-pill";
import { Toolbar } from "@/components/console/toolbar";
import { PublishingStatus } from "@/components/presence/publishing-status";
import { PresenceFrame } from "@/components/presence/presence-frame";
import { ChangeOutcome } from "@/components/presence/edit/change-outcome";
import { HolidayWhy } from "@/components/presence/holiday-why";
import { useChangeOutcomes, useEditCapabilities, useKeepNetworkChange, useListingChanges, usePresenceEditMutations, useRequests } from "@/hooks/use-presence-edit";
import { useListingQuery } from "@/hooks/use-presence-listing";
import { useLocale } from "@/hooks/use-locale";
import { useNow } from "@/hooks/use-now";
import type { PresenceScope } from "@/hooks/use-presence-scope";
import { capabilityFor, errorWords, fieldTitle, requestGroups, requestStatus, requestSteps, shortChange, standSteps, type ChangeCardData, type NetworkChangedItem, type RequestGroupId } from "@/lib/presence-edit";
import { primaryEntry } from "@/lib/presence-panels";
import { REQUEST_GROUP_ORDER, REQUEST_GROUP_TONE, diffRows, requestGroupLabel, requestGroupOf, requestRowStatus, requestWho } from "@/lib/presence-console";

type Filter = RequestGroupId | "all";

const FILTERS: Filter[] = ["all", ...REQUEST_GROUP_ORDER];

function useFilter(): [Filter, (f: Filter) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const raw = params?.get("filter");
  const value: Filter = FILTERS.includes(raw as Filter) ? (raw as Filter) : "all";
  const set = useCallback(
    (f: Filter) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      p.set("filter", f);
      p.delete("item");
      router.replace(`${pathname}?${p.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );
  return [value, set];
}

function Body({ scope }: { scope: PresenceScope }) {
  const { panelLocation: location, panelNetwork: network } = scope;
  const now = useNow();
  const { formatDateTime } = useLocale();
  const listingQ = useListingQuery(location, network);
  const entry = primaryEntry(listingQ.data);
  const caps = useEditCapabilities();
  const changesQ = useListingChanges(listingQ.data?.listing?.id);
  const outcomes = useChangeOutcomes(listingQ.data?.listing?.id, changesQ.data?.items, caps.data);
  const m = usePresenceEditMutations(listingQ.data?.listing?.id);
  const requestsQ = useRequests(listingQ.data?.listing?.id);
  const keep = useKeepNetworkChange();
  const [filter, setFilter] = useFilter();
  const [search, setSearch] = useState("");
  const [confirm, setConfirm] = useState<ChangeCardData | null>(null);
  const label = entry?.label ?? scope.fallbackLabel ?? "your listing";

  // The compiler memoizes this; the group of each row is the api's own word (`requestGroupOf`).
  const rows = (() => {
    if (!changesQ.data || !caps.data || !entry) return null;
    const g = requestGroups(changesQ.data.items, now);
    return [...g.open, ...g.recent, ...g.older].map((c) => ({ c, st: requestStatus(c, entry.label, caps.data.can, entry.publishing ?? null, { when: (iso) => formatDateTime(iso), now }) }));
  })();

  if (listingQ.isError && !listingQ.data) return <ErrorState what="your listing" onRetry={() => void listingQ.refetch()} />;
  if (changesQ.isError || caps.isError) return <ErrorState what="your requests" reason="This is a problem loading the list, not an empty one." onRetry={() => { void changesQ.refetch(); void caps.refetch(); }} />;
  if (!listingQ.isPending && (!listingQ.data?.listing?.id || !entry)) {
    return <EmptyState title="No listing to show requests for yet" text="Requests appear once your listing is connected and has synced." action={<Button asChild size="sm"><Link href="/dashboard/presence">Check connection</Link></Button>} />;
  }
  if (listingQ.isPending || changesQ.isPending || caps.isPending || !rows) return <LoadingState shape="split" label="Loading requests" />;

  const groupOf = (r: (typeof rows)[number]) => requestGroupOf(r.c, r.st);
  // What the network changed by itself is not one of our changes: it is read from the listing and counted by the api.
  const changedByNetwork = (requestsQ.data?.items ?? []).filter((i): i is NetworkChangedItem => i.group === "network_changed");
  const counts = (f: Filter) => (f === "all" ? rows.length : f === "network_changed" ? requestsQ.data?.counts.network_changed ?? changedByNetwork.length : rows.filter((r) => groupOf(r) === f).length);
  const term = search.trim().toLowerCase();
  const shown = rows.filter((r) => (filter === "all" || groupOf(r) === filter) && (!term || `${fieldTitle(r.c.field)} ${shortChange(r.c.field, r.c.before, r.c.after)}`.toLowerCase().includes(term)));
  const busy = m.approve.isPending || m.reject.isPending || m.undo.isPending;
  const cap = capabilityFor(caps.data, entry?.network);

  return (
    <>
      <PublishingStatus location={location} network={network} />
      <Toolbar chips={FILTERS.map((f) => ({ key: f, label: f === "all" ? "All" : requestGroupLabel(f, label), count: counts(f) }))} value={filter} onChange={(k) => setFilter(k as Filter)} search={{ value: search, onChange: setSearch, placeholder: "Search requests…" }} />
      {requestsQ.isError && filter !== "network_changed" ? <p role="alert" className="text-sm text-destructive">We could not read what {label} changed by itself. The changes below are still right.</p> : null}
      {filter === "network_changed" ? (
        requestsQ.isPending ? (
          <LoadingState shape="split" label={`Loading what ${label} changed`} />
        ) : requestsQ.isError ? (
          <ErrorState what={`what ${label} changed`} reason="This is a problem loading it, not an empty list." onRetry={() => void requestsQ.refetch()} />
        ) : changedByNetwork.length === 0 ? (
          <EmptyState title={`${label} has not changed anything`} text="If it changes your name, hours or details by itself, you will see it here and can keep its version or put yours back." />
        ) : (
          <ul className="flex flex-col gap-2" aria-label={`What ${label} changed`}>
            {changedByNetwork.map((i) => (
              <li key={i.id} className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                <p className="font-medium">{fieldTitle(i.field)}</p>
                <p className="text-sm text-muted-foreground">{i.before ? `You had: ${i.before}. ` : ""}{i.suggested ? `${label} now shows: ${i.suggested}.` : `${label} changed it.`}</p>
                {keep.isError && keep.variables?.field === i.field ? <p role="alert" className="text-sm text-destructive">{errorWords(keep.error)}</p> : null}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={keep.isPending || !caps.data?.can.propose} onClick={() => keep.mutate({ listingId: i.listingId, network: i.network, field: i.field, label: i.path ?? undefined, externalId: i.externalId ?? undefined, suggested: i.suggested ?? undefined }, { onSuccess: () => void requestsQ.refetch() })}>
                    Keep {label}&apos;s
                  </Button>
                  {i.canPutBack ? <Button asChild size="sm" variant="ghost"><Link href="/dashboard/presence/listing">Put mine back</Link></Button> : null}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : rows.length === 0 ? (
        <EmptyState title="No requests yet" text={`Changes you prepare in Listing appear here, from waiting to applied.`} action={<Button asChild size="sm"><Link href="/dashboard/presence/listing">Edit listing</Link></Button>} />
      ) : shown.length === 0 ? (
        <EmptyState title="No request matches" text="Try another filter or clear the search." />
      ) : (
        <QueueSplit
          strict
          renderUnlisted={() => <ItemGone what="request" />}
          held={rows}
          listLabel="Requests"
          items={shown}
          itemKey={(r) => r.c.id}
          renderItem={(r) => (
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5 font-medium">
                {fieldTitle(r.c.field)}
                <span className="ml-auto text-micro font-normal text-muted-foreground">{formatDateTime(r.c.createdAt)}</span>
              </span>
              <span className="line-clamp-2 text-muted-foreground">{shortChange(r.c.field, r.c.before, r.c.after)}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <StatusPill tone={REQUEST_GROUP_TONE[groupOf(r)]}>{requestRowStatus(groupOf(r), r.c, label)}</StatusPill>
                {requestWho(r.c) ? <span className="text-micro text-muted-foreground">{requestWho(r.c)}</span> : null}
              </span>
            </span>
          )}
          renderDetail={(r) => {
            const failure = (m.approve.variables === r.c.id && m.approve.error) || (m.reject.variables === r.c.id && m.reject.error) || (m.undo.variables === r.c.id && m.undo.error) || null;
            const steps = requestSteps(r.c, label, (iso) => formatDateTime(iso));
            return (
              <>
                <section aria-label={fieldTitle(r.c.field)} className="flex flex-col gap-3 rounded-lg border bg-card p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold">{fieldTitle(r.c.field)}</h2>
                    <span className="text-micro text-muted-foreground">{requestWho(r.c) || "prepared by your team"}</span>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Part</TableHead>
                        <TableHead>On {label} now</TableHead>
                        <TableHead>Change to</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {diffRows(r.c.field, r.c.before, r.c.after).map((d, i) => (
                        <TableRow key={i}>
                          <TableCell>{d.part}</TableCell>
                          <TableCell className="text-muted-foreground">{d.now}</TableCell>
                          <TableCell className="font-semibold">{d.next}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {r.c.field === "specialHours" ? <HolidayWhy changeId={r.c.id} label={label} /> : null}
                  <p className="text-sm text-muted-foreground">{requestRowStatus(groupOf(r), r.c, label)}{r.c.groupReason ? `: ${r.c.groupReason}` : r.st.reason ? `: ${r.st.reason}` : ""}</p>
                  {r.c.mayReverify ? <p className="text-sm text-warning-on-tint">{label} may ask you to verify your listing again after this change.</p> : null}
                  {r.c.notes.map((n, i) => <p key={`${i}:${n}`} className="text-sm text-warning-on-tint">{n}</p>)}
                  {(r.c.validation?.issues ?? []).map((i, k) => <p key={`${k}:${i.message}`} className="text-sm text-destructive">{i.message}</p>)}
                  {failure ? <p role="alert" className="text-sm text-destructive">{errorWords(failure)}</p> : null}
                  {r.c.status === "live" && <ChangeOutcome slot={outcomes.slotFor(r.c)} />}
                  <div className="flex flex-wrap items-center gap-2">
                    {r.st.next.kind === "decide" ? (
                      <>
                        <Button disabled={busy} onClick={() => setConfirm(r.c)}>Approve</Button>
                        <Button variant="outline" disabled={busy} onClick={() => m.reject.mutate(r.c.id)}>Not now</Button>
                        <Button asChild variant="ghost"><Link href="/dashboard/presence/listing">Edit first</Link></Button>
                      </>
                    ) : null}
                    {r.st.next.kind === "redo" && groupOf(r) !== "replaced" ? <Button asChild variant="outline"><Link href="/dashboard/presence/listing">{groupOf(r) === "not_sent" ? "Edit and try again" : r.st.next.label}</Link></Button> : null}
                    {r.st.next.kind === "fix" ? (
                      <Button asChild variant="outline">
                        {r.st.next.external ? <a href={r.st.next.href} target="_blank" rel="noopener noreferrer">{r.st.next.label}</a> : <Link href={r.st.next.href}>{r.st.next.label}</Link>}
                      </Button>
                    ) : null}
                  </div>
                </section>
                <section aria-label="Where this stands" className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                  <h2 className="text-base font-semibold">Where this stands</h2>
                  <ol className="flex flex-col divide-y text-sm">
                    {standSteps(r.c, groupOf(r), label, (iso) => formatDateTime(iso)).map((st) => (
                      <li key={st.title} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                        <span className="min-w-0"><b className="block font-medium">{st.title}</b>{st.note ? <span className="block text-micro text-muted-foreground">{st.note}</span> : null}</span>
                        <StatusPill tone={st.pill === "Done" ? "ok" : st.pill === "Waiting on you" ? "high" : st.pill === "Refused" || st.pill === "Failed" ? "crit" : st.pill === "Not sent" || st.pill === "Not live" ? "med" : "info"}>{st.pill}</StatusPill>
                      </li>
                    ))}
                  </ol>
                </section>
                <section aria-label="History" className="flex flex-col gap-2 rounded-lg border bg-card p-4">
                  <h2 className="text-base font-semibold">History</h2>
                  {steps.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has happened to this request yet.</p> : <ul className="flex flex-col gap-1 text-sm">{steps.map((s) => <li key={s}>{s}</li>)}</ul>}
                </section>
              </>
            );
          }}
        />
      )}
      <ConfirmAction
        open={confirm !== null}
        onOpenChange={(o) => { if (!o) setConfirm(null); }}
        title={`Send this change to ${label}?`}
        what={cap ? `${label} usually shows it within a day. Everything else on your listing stays the same.` : "It is sent to the network once approved."}
        where={label}
        cost={0}
        confirmLabel="Approve and send"
        pending={m.approve.isPending}
        onConfirm={() => { if (confirm) m.approve.mutate(confirm.id); }}
      />
    </>
  );
}

/** Presence › Requests (T2): every change to the listing, what it changes, and where it stands. Approve and send is confirmed; Not now declines. */
export function RequestsPage() {
  return (
    <PresenceFrame
      title="Requests"
      description="Changes to your listing. Peakhour or your team prepares them, you approve them, and then they are sent."
      actions={
        <Button asChild variant="outline">
          <Link href="/dashboard/presence/listing">Edit listing</Link>
        </Button>
      }
    >
      {(scope) => <Body scope={scope} />}
    </PresenceFrame>
  );
}
