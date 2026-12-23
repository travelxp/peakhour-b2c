"use client";

import { useState } from "react";
import Link from "next/link";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useHolidayAutonomy, useHolidaySet } from "@/hooks/use-presence-edit";
import { errorWords, type HolidayMode } from "@/lib/presence-edit";

export const HOLIDAY_MODE_LABEL: Record<HolidayMode, string> = { off: "Off", ask: "Ask me first", auto: "Send by itself" };

/**
 * Settings > Autonomy > Presence holiday hours (prototype, Presence > Listing: "Prepare holiday hours from my holiday calendar ... Ask me first / Send by itself.
 * Send by itself is set in Settings › Autonomy and is for owners and admins only"). The SAME setting the Listing page's holiday card reads and writes
 * (`org_businesses.presenceHolidayAutonomy`, the api refuses anyone below admin). It covers Peakhour-prepared holiday hours ONLY: the assistant's and a teammate's
 * changes always wait for a person, whatever this says (the api's `mayAutoApprove`). Switching ON "Send by itself" asks first. A read that fails is said, with Try again.
 */
export function HolidayAutonomyCard() {
  const q = useHolidayAutonomy();
  const set = useHolidaySet(undefined);
  const [pending, setPending] = useState<HolidayMode | null>(null);
  const a = q.data;

  function choose(next: HolidayMode) {
    if (!a || next === a.mode) return;
    // Send by itself lets Peakhour publish without a person: it asks first. Lowering it does not.
    if (next === "auto") setPending(next);
    else set.setMode.mutate(next);
  }

  return (
    <Card data-agent="presence-holidays">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Presence holiday hours</CardTitle>
        <span className="flex items-center gap-3 text-sm">
          {a ? <StatusPill tone={a.mode === "off" ? "info" : "ok"}>{HOLIDAY_MODE_LABEL[a.mode]}</StatusPill> : null}
          <Link href="/dashboard/presence/listing#holiday-set" className="text-primary underline-offset-2 hover:underline">Open Listing</Link>
        </span>
      </CardHeader>
      <CardContent className="grid gap-3">
        {q.isError ? (
          <ErrorState what="Holiday hours setting" onRetry={() => void q.refetch()} />
        ) : !a ? (
          <LoadingState shape="form" />
        ) : (
          <>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Prepare holiday hours from my holiday calendar</span>
              <p className="text-micro text-muted-foreground">4 weeks ahead, for Diwali, Onam, Christmas and the rest. Your own rule list, no outside data.</p>
              <ToggleGroup type="single" variant="outline" size="sm" value={a.mode} disabled={!a.canSet || set.setMode.isPending} aria-label="Holiday hours" className="flex-wrap justify-start" onValueChange={(v) => { if (v) choose(v as HolidayMode); }}>
                {(a.modes ?? (["off", "ask", "auto"] as HolidayMode[])).map((m) => (
                  <ToggleGroupItem key={m} value={m} className="px-3">{HOLIDAY_MODE_LABEL[m]}</ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-micro text-muted-foreground">
                {a.mode === "auto" ? "Peakhour sends them 4 weeks ahead and tells you in Activity." : a.mode === "ask" ? "Peakhour prepares them and waits for your approval in Requests." : "Peakhour does not prepare holiday hours."}
              </p>
              <p className="text-micro text-muted-foreground">Send by itself is for owners and admins only. Changes the assistant or a teammate proposes always wait for a person.</p>
              {!a.canSet ? <p className="text-micro text-muted-foreground">Only an owner or admin can change this.</p> : null}
              {set.setMode.isError ? <p role="alert" className="text-sm text-destructive">{errorWords(set.setMode.error)}</p> : null}
            </div>
          </>
        )}
      </CardContent>
      <ConfirmAction
        open={pending !== null}
        onOpenChange={(o) => { if (!o) setPending(null); }}
        title="Let Peakhour send holiday hours by itself?"
        what="It prepares your holiday hours 4 weeks ahead and sends them to your listing without asking. Each one shows in Activity."
        where="Your listing"
        stops="You can switch it back to Ask me first here at any time."
        cost="free"
        confirmLabel="Switch on"
        pending={set.setMode.isPending}
        onConfirm={() => { if (pending) set.setMode.mutate(pending, { onSettled: () => setPending(null) }); }}
      />
    </Card>
  );
}
