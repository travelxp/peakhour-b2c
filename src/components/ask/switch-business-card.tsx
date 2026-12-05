"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PriceButton } from "@/components/console/price-button";
import { useAuth } from "@/providers/auth-provider";

/**
 * The answer card for a request about ANOTHER business ("Draft a Bengaluru version"): the draft is shown, nothing is scheduled, and
 * "Switch to <business> · free" moves the session there first (acting on a business needs it to be the active one).
 *
 * CONTRACT: the Ask tool `switch_business` (peakhour-api `ai/ask/engines/workspace`) returns
 * `{ kind: "switch_business", businessId, businessName, title?, text?, note }`. It is offered only to an organization with more than one
 * business, and only finds the business the person means; the switch itself is this card's button, through the ordinary switcher.
 * Its other results (`this_business`, `which_business`, `no_such_business`) show no card: the answer's words carry them.
 */
export interface SwitchBusinessCard {
  businessId: string;
  businessName: string;
  title?: string;
  text?: string;
}

/** Pure: the cards named by a list of tool outputs. One per business, whatever the number of tool calls. */
export function switchCardsFrom(outputs: unknown[]): SwitchBusinessCard[] {
  const seen = new Map<string, SwitchBusinessCard>();
  for (const o of outputs) {
    if (!o || typeof o !== "object") continue;
    const r = o as Record<string, unknown>;
    if (r.kind !== "switch_business" || typeof r.businessId !== "string" || typeof r.businessName !== "string") continue;
    if (seen.has(r.businessId)) continue;
    seen.set(r.businessId, {
      businessId: r.businessId,
      businessName: r.businessName,
      title: typeof r.title === "string" ? r.title : undefined,
      text: typeof r.text === "string" ? r.text : undefined,
    });
  }
  return [...seen.values()];
}

export function SwitchBusinessCardView({ card }: { card: SwitchBusinessCard }) {
  const { business, switchBusiness } = useAuth();
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const already = business?._id === card.businessId;

  async function onSwitch() {
    setPending(true);
    try {
      await switchBusiness(card.businessId, { announce: true });
    } finally {
      setPending(false);
    }
  }

  async function onCopy() {
    if (!card.text) return;
    try {
      await navigator.clipboard.writeText(card.text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div data-slot="switch-business-card" className="flex w-full max-w-[85%] flex-col gap-1.5 rounded-lg border bg-background p-3 text-sm">
      <b>{card.title ?? `Draft for ${card.businessName}`}</b>
      {card.text && <p className="whitespace-pre-wrap">{card.text}</p>}
      <span className="text-micro text-muted-foreground">
        {already ? `You are already in ${card.businessName}.` : "This is another business. Switch to it to schedule the draft."}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {!already && (
          <PriceButton size="sm" price={0} onClick={onSwitch} disabled={pending}>
            Switch to {card.businessName}
          </PriceButton>
        )}
        {card.text && (
          <Button size="sm" variant="outline" onClick={onCopy}>
            {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
            {copied ? "Copied" : "Copy text"}
          </Button>
        )}
      </div>
    </div>
  );
}
