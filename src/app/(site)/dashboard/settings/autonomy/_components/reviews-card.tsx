"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/console/confirm-action";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { StatusPill } from "@/components/console/status-pill";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError } from "@/lib/api";
import { presenceApi } from "@/lib/api/presence";
import { ALWAYS_ASKS, MODE_OPTIONS, SOURCE_OPTIONS, modeAllowed, modeSummary, writtenPriceLine, type AutonomyMode, type AutonomySource } from "@/lib/presence-reviews";

const KEY = ["presence-review-autonomy"] as const;

/**
 * Settings > Autonomy > Reviews: the opt-in thank-you reply to 4 and 5 star reviews. Off until someone chooses.
 * Ask me first and Send by itself are for an owner or admin (the api refuses anyone else). The price is the rate card's, said before it is chosen.
 */
export function ReviewsAutonomyCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => presenceApi.reviewAutonomy(), staleTime: 60_000 });
  const [pending, setPending] = useState<{ mode: AutonomyMode; source: AutonomySource } | null>(null);
  const save = useMutation({
    mutationFn: (v: { mode: AutonomyMode; source: AutonomySource }) => presenceApi.setReviewAutonomy(v.mode, v.source),
    onSuccess: (_r, v) => {
      toast.success(v.mode === "off" ? "Review replies are off." : "Saved.");
      void qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) => toast.error(err instanceof ApiError && err.message ? err.message : "Couldn't save this. Try again in a moment."),
  });
  const a = q.data;

  function choose(next: { mode: AutonomyMode; source: AutonomySource }) {
    if (!a) return;
    // switching ON asks first (it starts Peakhour writing replies, and Send by itself publishes them); switching OFF or between sources of an Off setting does not
    if (next.mode === "off") save.mutate(next);
    else setPending(next);
  }

  return (
    <Card data-agent="reviews">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">Reviews</CardTitle>
        <span className="flex items-center gap-3 text-sm">
          {a ? <StatusPill tone={a.mode === "off" ? "info" : "ok"}>{MODE_OPTIONS.find((m) => m.key === a.mode)?.label}</StatusPill> : null}
          <Link href="/dashboard/presence/reviews" className="text-primary underline-offset-2 hover:underline">Open Reviews</Link>
        </span>
      </CardHeader>
      <CardContent className="grid gap-4">
        {q.isError ? (
          <ErrorState what="Review reply settings" onRetry={() => void q.refetch()} />
        ) : !a ? (
          <LoadingState shape="form" />
        ) : (
          <>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Thank-you replies to 4 and 5 star reviews</span>
              <ToggleGroup type="single" variant="outline" size="sm" value={a.mode} disabled={save.isPending} aria-label="Review replies" className="flex-wrap justify-start" onValueChange={(v) => { if (v && v !== a.mode) choose({ mode: v as AutonomyMode, source: a.source }); }}>
                {MODE_OPTIONS.map((m) => (
                  <ToggleGroupItem key={m.key} value={m.key} className="px-3" disabled={!modeAllowed(m.key, a)}>
                    {m.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-micro text-muted-foreground">{modeSummary(a.mode, a.source, a.writtenPeaks)}</p>
              {!a.canEdit ? <p className="text-micro text-muted-foreground">Only people who can edit can change this.</p> : !a.canChoose ? <p className="text-micro text-muted-foreground">Only an owner or admin can switch this on. You can switch it off.</p> : null}
            </div>
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">Where the words come from</span>
              <ToggleGroup type="single" variant="outline" size="sm" value={a.source} disabled={save.isPending || !a.canChoose || !a.canEdit} aria-label="Where review replies come from" className="flex-wrap justify-start" onValueChange={(v) => { if (v && v !== a.source) choose({ mode: a.mode, source: v as AutonomySource }); }}>
                {SOURCE_OPTIONS.map((s) => (
                  <ToggleGroupItem key={s.key} value={s.key} className="px-3" disabled={s.key === "written" && a.writtenPeaks === null}>
                    {s.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-micro text-muted-foreground">{a.source === "written" ? writtenPriceLine(a.writtenPeaks) : "Free. Peakhour picks one of your saved thank-you replies and fills in the name, the product and your shop."}</p>
            </div>
            <div className="grid gap-1">
              <span className="text-sm font-medium">It always asks you about</span>
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                {ALWAYS_ASKS.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          </>
        )}
      </CardContent>
      <ConfirmAction
        open={pending !== null}
        onOpenChange={(o) => { if (!o) setPending(null); }}
        title={pending?.mode === "auto" ? "Let Peakhour send thank-yous by itself?" : "Let Peakhour write thank-yous?"}
        what={pending?.mode === "auto" ? "It replies to new 4 and 5 star reviews under your business name, in public. Each reply is in your work log and you can edit it afterwards." : "It drafts a thank-you for new 4 and 5 star reviews and waits for you to send each one."}
        where="Your reviews"
        cost={pending?.source === "written" ? writtenPriceLine(a?.writtenPeaks ?? null) : "Free"}
        confirmLabel="Switch on"
        pending={save.isPending}
        onConfirm={() => { if (pending) save.mutate(pending, { onSettled: () => setPending(null) }); }}
      />
    </Card>
  );
}
