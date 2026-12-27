"use client";

import { useState } from "react";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useReviewAsk } from "@/hooks/use-presence-review-ask";
import { ASK_MAX_DAYS, ASK_MIN_DAYS, askRules, canSwitchOn, channelPickable, countsLine, dayWord, feeLine, orderChannels, parseDays, sendingWarning, summaryLine, whyNotReady, type ReviewAsk } from "@/lib/presence-review-ask";

/**
 * Get more reviews > Ask after delivery. Off until an owner or admin switches it on; anyone who can edit may switch it off.
 * ★MARKUP ONLY: the words and rules are in `lib/presence-review-ask.ts`; the api checks the role, the channels and the delay.
 */
export function ReviewAskCard() {
  const { q, save } = useReviewAsk();
  const a = q.data;
  if (q.isError && !a) return <Card className="p-4"><ErrorState what="Ask after delivery" onRetry={() => void q.refetch()} /></Card>;
  if (!a) return <Card className="p-4"><LoadingState shape="form" /></Card>;
  // keyed on what is saved, so the form starts again from it after a save (no effect copying props into state)
  return <AskForm key={`${a.mode}|${a.channels.join(",")}|${a.delayDays}`} a={a} save={save} />;
}

function AskForm({ a, save }: { a: ReviewAsk; save: ReturnType<typeof useReviewAsk>["save"] }) {
  const [channels, setChannels] = useState<string[]>(a.channels);
  const [daysText, setDaysText] = useState(String(a.delayDays));
  const [confirm, setConfirm] = useState(false);
  const on = a.mode === "on";
  const days = parseDays(daysText);
  const ordered = orderChannels(a.available, channels);
  const check = canSwitchOn(a, ordered);
  // an owner or admin changes the choices; anyone else can only switch it off
  const readOnly = !a.canEdit || !a.canChoose;
  const dirty = days !== null ? days !== a.delayDays || ordered.join(",") !== orderChannels(a.available, a.channels).join(",") : true;
  const shownDays = days ?? a.delayDays;

  return (
    <Card className="space-y-3 p-4 md:p-5" data-testid="review-ask-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Ask after delivery</h2>
        <StatusPill tone={on ? "ok" : "info"}>{on ? "On" : "Off"}</StatusPill>
      </div>
      <p className={sendingWarning(a) ? "text-sm font-medium text-warning-on-tint" : "text-sm text-muted-foreground"} role={sendingWarning(a) ? "status" : undefined} data-testid="review-ask-summary">{summaryLine(a)}</p>
      <div className="grid gap-1.5">
        <span className="text-sm font-medium">Ask on</span>
        <ToggleGroup type="multiple" variant="outline" size="sm" value={channels} disabled={readOnly || save.isPending} aria-label="Channels to ask on" className="flex-wrap justify-start" onValueChange={(v) => setChannels(orderChannels(a.available, v))}>
          {a.available.map((c) => (
            <ToggleGroupItem key={c.key} value={c.key} className="px-3" disabled={!channelPickable(c, channels)}>
              {c.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ul className="text-micro text-muted-foreground">
          {a.available.map((c) => (
            <li key={c.key}>{c.label}: {c.ready ? c.feeNote ?? "Ready." : whyNotReady(c.why)}</li>
          ))}
        </ul>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="review-ask-days" className="text-sm font-medium">Days after delivery</Label>
        <Input id="review-ask-days" inputMode="numeric" value={daysText} disabled={readOnly || save.isPending} onChange={(e) => setDaysText(e.target.value)} onBlur={() => setDaysText(String(days ?? a.delayDays))} className="w-24" aria-invalid={days === null} />
        <p className="text-micro text-muted-foreground">{days === null ? `Choose a whole number of days from ${ASK_MIN_DAYS} to ${ASK_MAX_DAYS}.` : `Choose ${ASK_MIN_DAYS} to ${ASK_MAX_DAYS} days. Now: ${dayWord(days)}.`}</p>
      </div>
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
        {askRules({ delayDays: shownDays, capDays: a.capDays }).map((l) => <li key={l}>{l}</li>)}
      </ul>
      <p className="text-sm" data-testid="review-ask-counts">{countsLine(a.counts)}</p>
      <div className="flex flex-wrap items-center gap-2">
        {on ? (
          <>
            {dirty ? <Button size="sm" disabled={readOnly || save.isPending || days === null || !check.ok} onClick={() => days !== null && save.mutate({ mode: "on", channels: ordered, delayDays: days })}>Save changes</Button> : null}
            <Button size="sm" variant="outline" disabled={!a.canEdit || save.isPending} onClick={() => save.mutate(!readOnly && dirty && days !== null ? { mode: "off", channels: ordered, delayDays: days } : { mode: "off" })}>Switch off</Button>
          </>
        ) : (
          <>
            {dirty && !readOnly ? <Button size="sm" variant="outline" disabled={save.isPending || days === null} onClick={() => days !== null && save.mutate({ mode: "off", channels: ordered, delayDays: days })}>Save</Button> : null}
            <Button size="sm" disabled={readOnly || save.isPending || days === null || !check.ok} onClick={() => setConfirm(true)}>Switch on</Button>
          </>
        )}
      </div>
      {!check.ok && !readOnly && (!on || dirty) ? <p className="text-micro text-muted-foreground">{check.why}</p> : null}
      {readOnly && !on && a.canEdit ? <p className="text-micro text-muted-foreground">Only an owner or admin can choose these and switch this on.</p> : null}
      {readOnly && on && a.canEdit ? <p className="text-micro text-muted-foreground">Only an owner or admin can change these. You can switch it off.</p> : null}
      {!a.canEdit ? <p className="text-micro text-muted-foreground">Only people who can edit can change this.</p> : null}
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title="Ask customers for a review after delivery?"
        what={`From now on, customers who agreed to messages are asked ${dayWord(shownDays)} after an order is delivered. Orders delivered before now are not asked. Each request is in your work log.`}
        where="Your customers' messages"
        cost={feeLine(a, ordered)}
        confirmLabel="Switch on"
        pending={save.isPending}
        onConfirm={() => days !== null && save.mutate({ mode: "on", channels: ordered, delayDays: days }, { onSettled: () => setConfirm(false) })}
      />
    </Card>
  );
}
