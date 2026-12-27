"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import type { ConsolePrice } from "@/components/console/price";
import { CREDITS_KEY, useCreditsRateCard } from "@/hooks/use-credits";
import { priceUseCases, type ActionCost } from "@/lib/action-cost";
import { linkedInContentApi } from "@/lib/api/linkedin-content";
import { driveAbilities } from "@/lib/drive/files-state";
import { learnVoiceFailure, learnVoiceLine, LEARN_VOICE_EDITOR_ONLY } from "@/lib/linkedin-voice-learn";
import { NO_PLAN_ACTION, NO_PLAN_HREF } from "@/lib/no-plan";
import { useAuth } from "@/providers/auth-provider";

/**
 * "Learn my voice again" (Content > LinkedIn): re-reads the published posts and writes a new voice card. A charged task, so the price is on the
 * button before it is pressed (rule E3), read off the rate card row `voice_card_generator`. The api charges one successful run and nothing for a
 * refusal, too few posts or a failure, and runs one at a time per business.
 *
 * ★NO DOUBLE CHARGE: off while a run is out; the running business sits in a shared set so a remount cannot start a second press while the first is out.
 * ★A BUSINESS SWITCH: the answer is stored with the business that asked and shown only to it.
 */
const VOICE_USE_CASE = "voice_card_generator";
const RUNNING = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function setRunning(id: string, on: boolean) {
  if (on) RUNNING.add(id);
  else RUNNING.delete(id);
  listeners.forEach((fn) => fn());
}

export function voicePrice(cost: ActionCost): ConsolePrice | undefined {
  if (cost.state === "free") return 0;
  if (cost.state === "priced") return cost.upTo ? { upTo: cost.peaks } : cost.peaks;
  return undefined;
}

export function LearnVoiceButton() {
  const qc = useQueryClient();
  const { business, org, orgs } = useAuth();
  const businessId = business?._id;
  const canRun = driveAbilities(orgs?.find((o) => o._id === org?._id)?.role).canEdit;
  const card = useCreditsRateCard();
  const waiting = card.isPending && card.fetchStatus === "fetching";
  const cost = priceUseCases(card.data?.useCases, [VOICE_USE_CASE], card.isError || (!card.data && !waiting));
  const m = useMutation({
    mutationFn: async (v: { businessId: string }) => {
      try {
        return await linkedInContentApi.learnVoice();
      } finally {
        setRunning(v.businessId, false);
      }
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["linkedin-voice-card"] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
    },
  });
  const mine = m.variables?.businessId === businessId;
  useEffect(() => {
    if (!mine) m.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the business changes
  }, [businessId]);
  const busy = useSyncExternalStore(subscribe, () => !!businessId && RUNNING.has(businessId), () => false);
  const failure = mine && m.isError ? learnVoiceFailure(m.error) : undefined;
  const unpriced = cost.state === "unknown";
  const off = !canRun || busy || cost.state === "loading" || unpriced;
  const reason = !canRun ? LEARN_VOICE_EDITOR_ONLY : unpriced ? "The price for this is not set yet, so it can't run." : undefined;
  const run = () => {
    // the shared set is read and taken in the same tick, so a second press before the button re-renders off is a no-op
    if (!businessId || !canRun || RUNNING.has(businessId)) return;
    setRunning(businessId, true);
    m.mutate({ businessId });
  };
  const line = mine && m.data ? learnVoiceLine(m.data) : undefined;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span title={reason} className="inline-flex">
          <PriceButton type="button" size="sm" variant="outline" price={voicePrice(cost)} disabled={off} onClick={run} aria-describedby={reason ? "learn-voice-reason" : undefined}>
            {busy ? "Learning…" : failure?.retry ? "Try again" : "Learn my voice again"}
            {unpriced ? <span className="font-normal opacity-75">· price not set</span> : null}
          </PriceButton>
        </span>
        {reason ? (
          <span id="learn-voice-reason" className="sr-only">
            {reason}
          </span>
        ) : null}
        <span className="text-micro text-muted-foreground">Reads your latest posts and writes a new voice card. Peakhour also relearns it by itself after you publish more, at the same price.</span>
      </div>
      {busy ? (
        <p role="status" className="text-xs text-muted-foreground">
          Learning your voice from your posts…
        </p>
      ) : failure ? (
        <div role={failure.addPeaks ? "status" : "alert"} className="flex flex-wrap items-center gap-3 rounded-md border bg-card px-3 py-2 text-xs">
          <p className="min-w-40 flex-1">{failure.text}</p>
          {failure.addPeaks ? (
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/peaks">Add Peaks</Link>
            </Button>
          ) : null}
          {failure.plan ? (
            <Button asChild size="sm" variant="outline">
              <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
            </Button>
          ) : null}
        </div>
      ) : line ? (
        <p role="status" className={line.tone === "info" ? "text-xs text-muted-foreground" : "text-xs"}>
          {line.text}
        </p>
      ) : null}
    </div>
  );
}
