"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { ApiError } from "@/lib/api";
import { useLocale } from "@/hooks/use-locale";
import { useCustomerLists, usePreviewCustomerList, useRefreshCustomerList, useSendCustomerList } from "@/hooks/use-customer-lists";
import type { CustomerListChannelRefresh, CustomerListRefreshResult } from "@/lib/api/audiences";
import { trackingChannelLabel } from "@/lib/tracking-copy";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import { mayAct, ROLE_REASON } from "@/lib/autonomy";

/** The words for a refresh that failed: the api's own sentence when it wrote one for the merchant, else one that says a channel may already have been updated (a refresh touches several). */
export function refreshRefusal(err: unknown): string {
  if (err instanceof ApiError && err.message) return err.message;
  return "We could not refresh the list. Some channels may already have been updated.";
}

/** The words for a refused send; the api's own sentence when it wrote one for the merchant. */
export function sendRefusal(err: unknown): string {
  if (err instanceof ApiError && err.message) return err.message;
  return "We could not send the list. Nothing was sent.";
}

/**
 * What Refresh now did, one sentence per channel. A channel that cannot take a list says so (never dropped); a failure carries the api's reason; an empty list says nobody agrees any more.
 * Pure, so each status is a test.
 */
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

export function refreshLines(r: CustomerListRefreshResult): string[] {
  const one = (c: CustomerListChannelRefresh): string => {
    const name = trackingChannelLabel(c.platform);
    if (!c.supported) return `${name}: not available yet. ${c.reason}`;
    switch (c.status) {
      case "refreshed":
        return `${name}: ${c.created ? "list created" : "list updated"}, ${plural(c.total, "customer")} on it (${c.added} added, ${c.removed} removed). ${c.excludedForConsent} left out because they did not agree to marketing.`;
      case "emptied":
        return `${name}: nobody agrees to marketing any more, so the list was taken off ${name}.`;
      case "nothing_to_send":
        return `${name}: no customer has agreed to marketing yet, so nothing was sent.`;
      case "not_recorded":
        return `${name}: sent, but the record of it could not be saved. ${c.reason}`;
      case "busy":
        return `${name}: another refresh is running. Try again in a minute.`;
      default:
        return `${name}: not refreshed. ${c.reason}`;
    }
  };
  const lines = r.channels.map(one);
  return r.source === "none" ? [r.reason, ...lines] : lines;
}

/** Customer lists: only customers who agreed to marketing, their email addresses hashed here before anything leaves. Free. */
export function CustomerListsCard() {
  const { formatNumber, formatDateTime } = useLocale();
  const lists = useCustomerLists();
  const preview = usePreviewCustomerList();
  const send = useSendCustomerList();
  const refresh = useRefreshCustomerList();
  const [name, setName] = useState("");
  const mayAdmin = mayAct(useOrgRole(), "admin");
  const channels = lists.data?.platforms ?? [];
  const open = channels.filter((c) => c.available);
  const channel = open[0]?.platform;
  const counts = preview.data?.counts;

  return (
    <section aria-labelledby="lists-h" className="space-y-3 rounded-lg border bg-card p-4">
      <div>
        <h2 id="lists-h" className="font-display text-base font-semibold">Customer lists</h2>
        <p className="text-sm text-muted-foreground">Send the customers who agreed to marketing to an ad channel, so your ads can reach them or people like them. Their email addresses are scrambled (hashed) here before anything leaves Peakhour. This is free.</p>
      </div>

      {lists.isError ? (
        <ErrorState what="your customer lists" onRetry={() => void lists.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => preview.mutate(undefined, { onError: (e) => toast.error(sendRefusal(e)) })} disabled={!mayAdmin || preview.isPending} title={mayAdmin ? undefined : ROLE_REASON.admin}>
              {preview.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Check who would be included
            </Button>
            <Button size="sm" variant="outline" onClick={() => { refresh.reset(); refresh.mutate(undefined, { onError: (e) => toast.error("The list was not refreshed.", { description: refreshRefusal(e) }) }) }} disabled={!mayAdmin || refresh.isPending} title={mayAdmin ? undefined : ROLE_REASON.admin} data-testid="refresh-now">
              {refresh.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Refresh now
            </Button>
            {counts && (
              <p className="text-sm" aria-live="polite">
                {formatNumber(counts.toSend)} to send: {formatNumber(counts.agreed)} of {formatNumber(counts.customers)} customers agreed to marketing{counts.truncated ? ", and you have more customers than one list can hold" : ""}.
              </p>
            )}
          </div>

          {refresh.data && (
            <ul className="space-y-0.5 text-sm" aria-live="polite" data-testid="refresh-result">
              {refreshLines(refresh.data).map((l, i) => <li key={`${i}-${l.slice(0, 24)}`}>{l}</li>)}
            </ul>
          )}

          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!mayAdmin || !channel || !name.trim()) return;
              send.mutate({ name: name.trim(), platform: channel }, {
                onSuccess: (r) => { toast.success("List sent.", { description: `${formatNumber(r.received ?? r.counts.toSend)} customers reached ${trackingChannelLabel(r.platform)}.` }); setName(""); },
                onError: (err) => toast.error("The list was not sent.", { description: sendRefusal(err) }),
              });
            }}
          >
            <label className="space-y-1 text-sm">
              <span className="font-medium">List name</span>
              <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Customers in the last year" className="w-72" />
            </label>
            <Button type="submit" size="sm" disabled={!mayAdmin || send.isPending || !channel || !name.trim()} title={mayAdmin ? undefined : ROLE_REASON.admin}>
              {send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send list{channel ? ` to ${trackingChannelLabel(channel)}` : ""}
            </Button>
          </form>
          {!mayAdmin && <p className="text-micro text-muted-foreground">{ROLE_REASON.admin}</p>}
          {channels.some((c) => !c.available) && (
            <ul className="space-y-1 text-micro text-muted-foreground">
              {channels.filter((c) => !c.available).map((c) => <li key={c.platform}>{trackingChannelLabel(c.platform)}: {"reason" in c ? c.reason : ""}</li>)}
            </ul>
          )}

          {lists.data && lists.data.lists.length > 0 && (
            <ul className="divide-y rounded-md border text-sm">
              {lists.data.lists.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span><span className="font-medium">{l.name}</span> <span className="text-muted-foreground">· {trackingChannelLabel(l.platform)} · {formatNumber(l.counts.toSend)} customers · {formatDateTime(l.createdAt)}</span></span>
                  <StatusPill tone={l.status === "sent" ? "ok" : "high"}>{l.status === "sent" ? "Sent" : "Not sent"}</StatusPill>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
