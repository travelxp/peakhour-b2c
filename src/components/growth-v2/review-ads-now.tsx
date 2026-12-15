"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import type { ConsolePrice } from "@/components/console/price";
import { CREDITS_KEY, useCreditsRateCard } from "@/hooks/use-credits";
import { growthApi } from "@/lib/api/growth";
import { reviewFailure, reviewResultLine, REVIEW_EDITOR_ONLY } from "@/lib/growth-ads-review";
import { priceUseCases, type ActionCost } from "@/lib/action-cost";
import { driveAbilities } from "@/lib/drive/files-state";
import { NO_PLAN_ACTION, NO_PLAN_HREF } from "@/lib/no-plan";
import { useAuth } from "@/providers/auth-provider";
import { cn } from "@/lib/utils";

/**
 * "Review LinkedIn ads now": runs the weekly ads review at once. A charged task, so the price is on the button before it is pressed (rule E3), read off
 * the rate card (`growth.optimizer_learn`). The api gates it itself and charges only a review that ran: a week already reviewed, a business with no
 * Growth set up and a business with nothing to review all answer "nothing to do" before the price is asked, so those say "Nothing was charged".
 *
 * ★NO DOUBLE CHARGE. The button is off while a review runs, and the business is held in `RUNNING` for the life of the request so that a remount
 * (a tab change, a remounted page) cannot start a second one while the first is out. The api also keeps one review per business per week.
 * ★A BUSINESS SWITCH: the answer is stored with the business that asked, and shown only to that business.
 */

/** The rate-card row the review bills (api `PILLAR_TASK.optimizerLearn`, mongodb 1380). Not in `ACTION_USE_CASES`: that table is shared with the api and the Shopify app. */
const REVIEW_USE_CASE = "growth.optimizer_learn";

const RUNNING = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
function setRunning(businessId: string, on: boolean) {
  if (on) RUNNING.add(businessId);
  else RUNNING.delete(businessId);
  listeners.forEach((fn) => fn());
}

/** The price a button carries: a figure only once the rate card has one, and never a made-up one. */
export function reviewPrice(cost: ActionCost): ConsolePrice | undefined {
  if (cost.state === "free") return 0;
  if (cost.state === "priced") return cost.upTo ? { upTo: cost.peaks } : cost.peaks;
  return undefined;
}

export function useAdsReview() {
  const qc = useQueryClient();
  const { business, org, orgs } = useAuth();
  const businessId = business?._id;
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  const canRun = driveAbilities(role).canEdit;
  const card = useCreditsRateCard();
  // "Loading" only while the request is really in flight; a card that is not coming (signed out, failed) reads as "no price", never as a figure.
  const waiting = card.isPending && card.fetchStatus === "fetching";
  const cost = priceUseCases(card.data?.useCases, [REVIEW_USE_CASE], card.isError || (!card.data && !waiting));
  const m = useMutation({
    mutationFn: async (v: { businessId: string }) => {
      if (RUNNING.has(v.businessId)) throw new DuplicateReview();
      setRunning(v.businessId, true);
      try {
        return await growthApi.runAdsReview();
      } finally {
        setRunning(v.businessId, false);
      }
    },
    // A review can add decisions, and it spends Peaks: read both again whatever the answer was.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["growth-v2"] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
    },
  });
  // An answer belongs to the business that asked. After a switch nothing of the old one shows, and the button starts fresh.
  const mine = m.variables?.businessId === businessId;
  useEffect(() => {
    if (!mine) m.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the business changes
  }, [businessId]);
  // Read from the shared set, so a remounted button still knows a review is out for this business and turns back on when it ends.
  const busy = useSyncExternalStore(subscribe, () => !!businessId && RUNNING.has(businessId), () => false);
  return {
    cost,
    canRun,
    busy,
    failed: mine && m.isError ? m.error : undefined,
    result: mine ? m.data : undefined,
    run: () => {
      if (!businessId || !canRun || busy) return;
      m.mutate({ businessId });
    },
  };
}

class DuplicateReview extends Error {
  constructor() {
    super("A review is already running.");
  }
}

type AdsReview = ReturnType<typeof useAdsReview>;

/** The header button. Off, with the reason, while it runs, while the price is not known, and for anyone below editor. */
export function ReviewAdsButton({ review }: { review: AdsReview }) {
  const { cost, canRun, busy, failed } = review;
  const f = failed ? reviewFailure(failed) : undefined;
  const unpriced = cost.state === "unknown";
  const price = reviewPrice(cost);
  const off = !canRun || busy || cost.state === "loading" || unpriced;
  const reason = !canRun ? REVIEW_EDITOR_ONLY : unpriced ? "The price for this is not set yet, so it can't run." : undefined;
  return (
    <>
      {/* A disabled button shows no tooltip of its own, so the reason sits on a wrapper (hover) and is read out by the button (touch, keyboard, screen reader). */}
      <span title={reason} className="inline-flex">
        <PriceButton variant="outline" price={price} disabled={off} onClick={review.run} aria-describedby={reason ? "review-ads-reason" : undefined}>
          {busy ? "Reviewing…" : f?.retry ? "Try again" : "Review LinkedIn ads now"}
          {unpriced ? <span className="font-normal opacity-75">· price not set</span> : null}
        </PriceButton>
      </span>
      {reason ? (
        <span id="review-ads-reason" className="sr-only">
          {reason}
        </span>
      ) : null}
    </>
  );
}

/** What the last press said: running, the answer, or why it did not run, with the next step. Nothing when idle. */
export function ReviewAdsNotice({ review }: { review: AdsReview }) {
  const { busy, failed, result } = review;
  if (busy) {
    return (
      <p role="status" className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">
        Reviewing your LinkedIn ads… New decisions join Needs you.
      </p>
    );
  }
  if (failed) {
    const f = reviewFailure(failed);
    return (
      <div role={f.addPeaks ? "status" : "alert"} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
        <p className="min-w-48 flex-1">{f.text}</p>
        {f.addPeaks ? (
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/peaks">Add Peaks</Link>
          </Button>
        ) : null}
        {f.plan ? (
          <Button asChild size="sm" variant="outline">
            <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
          </Button>
        ) : null}
        {f.settings ? (
          <Button asChild size="sm" variant="outline">
            <Link href="/dashboard/settings/autonomy">Open Autonomy</Link>
          </Button>
        ) : null}
      </div>
    );
  }
  if (result) {
    const line = reviewResultLine(result);
    return (
      <p role="status" className={cn("rounded-lg border bg-card px-4 py-3 text-sm", line.tone === "info" && "text-muted-foreground")}>
        {line.text}
      </p>
    );
  }
  return null;
}
