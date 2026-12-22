"use client";

import { useState } from "react";
import Link from "next/link";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useReviewAsk } from "@/hooks/use-presence-review-ask";
import { askRules, canSwitchOn, countsLine, dayWord, feeLine, orderChannels, sendingWarning, summaryLine } from "@/lib/presence-review-ask";

/**
 * Settings > Autonomy > Ask after delivery: asks customers for a review a few days after an order is delivered. Off until an owner or admin switches it on.
 * Channels and the number of days are chosen on the Reviews page (one place for the choices); this switch uses what is saved there. The api checks the role.
 */
export function ReviewAskAutonomyCard() {
  const { q, save } = useReviewAsk();
  const [confirm, setConfirm] = useState(false);
  const a = q.data;
  const ready = a ? canSwitchOn(a, a.channels) : { ok: true as const };

  return (
    <Card data-agent="review-ask">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Ask after delivery</CardTitle>
        <span className="flex items-center gap-3 text-sm">
          {a ? <StatusPill tone={a.mode === "on" ? "ok" : "info"}>{a.mode === "on" ? "On" : "Off"}</StatusPill> : null}
          <Link href="/dashboard/presence/reviews" className="text-primary underline-offset-2 hover:underline">Open Reviews</Link>
        </span>
      </CardHeader>
      <CardContent className="grid gap-4">
        {q.isError && !a ? (
          <ErrorState what="Ask after delivery settings" onRetry={() => void q.refetch()} />
        ) : !a ? (
          <LoadingState shape="form" />
        ) : (
          <>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Ask customers for a review after delivery</span>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={a.mode}
                disabled={save.isPending || !a.canEdit}
                aria-label="Ask after delivery"
                className="flex-wrap justify-start"
                onValueChange={(v) => {
                  if (!v || v === a.mode) return;
                  if (v === "off") save.mutate({ mode: "off" });
                  else setConfirm(true);
                }}
              >
                <ToggleGroupItem value="off" className="px-3">Off</ToggleGroupItem>
                <ToggleGroupItem value="on" className="px-3" disabled={!ready.ok}>On</ToggleGroupItem>
              </ToggleGroup>
              <p className={sendingWarning(a) ? "text-sm font-medium text-warning-on-tint" : "text-micro text-muted-foreground"} role={sendingWarning(a) ? "status" : undefined}>{summaryLine(a)}</p>
              {a.mode === "off" && a.canChoose && !ready.ok ? <p className="text-micro text-muted-foreground">{a.channels.length === 0 ? "Choose the channels on the Reviews page, and press Save there, before switching this on." : ready.why}</p> : null}
              {!a.canEdit ? <p className="text-micro text-muted-foreground">Only people who can edit can change this.</p> : !a.canChoose ? <p className="text-micro text-muted-foreground">{a.mode === "on" ? "Only an owner or admin can switch this on. You can switch it off." : "Only an owner or admin can switch this on."}</p> : null}
            </div>
            <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
              {askRules(a).map((l) => <li key={l}>{l}</li>)}
            </ul>
            <p className="text-sm">{countsLine(a.counts)}</p>
          </>
        )}
      </CardContent>
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title="Ask customers for a review after delivery?"
        what={a ? `From now on, customers who agreed to messages are asked ${dayWord(a.delayDays)} after an order is delivered. Orders delivered before now are not asked. Each request is in your work log.` : ""}
        where="Your customers' messages"
        cost={a ? feeLine(a, a.channels) : "Free from Peakhour."}
        confirmLabel="Switch on"
        pending={save.isPending}
        onConfirm={() => { if (a) save.mutate({ mode: "on", channels: orderChannels(a.available, a.channels), delayDays: a.delayDays }, { onSettled: () => setConfirm(false) }); }}
      />
    </Card>
  );
}
