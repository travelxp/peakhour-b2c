"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/console/page-states";
import { useDismissOfferIdea } from "@/hooks/use-commerce-offers";
import { useCommerceAccess } from "@/hooks/use-can-decide-prices";
import type { Recommendation } from "@/hooks/use-commerce-recommendations";
import { useLocale } from "@/hooks/use-locale";
import { SAFETY_REASON } from "@/lib/commerce-decide";
import { ideaCostWords } from "@/lib/api/commerce-offers";

export const NO_CAMPAIGN_TITLE = "No campaign ideas waiting";
export const NO_CAMPAIGN_TEXT = "Peakhour writes a set of campaign ideas every night when it finds something worth promoting. Nothing is charged when it finds none.";

/** The first `max` characters as a person counts them: whole graphemes (a flag, a family emoji or an accented letter is never split). */
export function cutGraphemes(text: string, max: number): string {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    let out = "";
    let n = 0;
    for (const { segment } of seg.segment(text)) {
      if (n === max) break;
      out += segment;
      n += 1;
    }
    return out;
  }
  return Array.from(text).slice(0, max).join("");
}

/** The promo composer, opened with the idea's title as the promo's name (the composer reads `name`; the merchant still picks the message and the shoppers). */
export function makePromoHref(title: string): string {
  return `/dashboard/commerce/promos?new=1&name=${encodeURIComponent(cutGraphemes(title, 80))}`;
}

/** Campaign ideas: written by Peakhour. "Make a promo" opens a WhatsApp promo message in Promo messages with the idea as its name; "Plan a campaign" opens Growth for ads. Not now is a safety action, so an editor may press it. */
export function CampaignIdeas({ ideas, focusId = null }: { ideas: Recommendation[]; focusId?: string | null }) {
  const { canAct } = useCommerceAccess();
  // the idea a link names (`?item=`): marked, and scrolled to once
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId || scrolledTo.current === focusId) return;
    const el = document.querySelector<HTMLElement>(`[data-idea-id="${focusId.replace(/[^0-9A-Za-z_-]/g, "")}"]`);
    if (!el) return;
    scrolledTo.current = focusId;
    el.scrollIntoView?.({ block: "center" });
  }, [focusId, ideas]);
  const dismiss = useDismissOfferIdea();
  const { formatNumber } = useLocale();
  if (ideas.length === 0) return <EmptyState title={NO_CAMPAIGN_TITLE} text={NO_CAMPAIGN_TEXT} />;
  return (
    <ul aria-label="Campaign ideas" className="flex min-w-0 flex-col rounded-lg border bg-card px-4">
      {ideas.map((i) => {
        const busy = dismiss.isPending && dismiss.variables?.id === i.id;
        return (
          <li key={i.id} data-idea-id={i.id} aria-current={focusId === i.id ? "true" : undefined} className={`flex flex-wrap items-center gap-2.5 border-t py-2.5 text-sm first:border-t-0${focusId === i.id ? " rounded-md ring-2 ring-primary/40" : ""}`}>
            <span className="flex min-w-48 max-w-full flex-1 flex-col gap-px wrap-break-word">
              <b>{i.title}</b>
              {(i.reasonSummary || i.subtitle) && <span className="text-micro text-muted-foreground">{i.reasonSummary || i.subtitle}</span>}
              <span className="text-micro text-muted-foreground">Written by Peakhour · {ideaCostWords({ peaksCharged: i.peaksCharged ?? null, peaksUnits: i.peaksUnits ?? null }, (n) => formatNumber(n, { maximumFractionDigits: 2 }))}</span>
            </span>
            <Button asChild size="sm" variant="outline"><Link href={makePromoHref(i.title)}>Make a promo</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href="/dashboard/growth/campaigns/new">Plan a campaign</Link></Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canAct || busy}
              title={canAct ? undefined : SAFETY_REASON}
              onClick={() => dismiss.mutate({ id: i.id }, { onSuccess: () => toast.success("Not now. It won't be suggested again."), onError: () => toast.error("Couldn't update that.", { description: "Nothing was changed. Try again." }) })}
            >
              Not now
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
