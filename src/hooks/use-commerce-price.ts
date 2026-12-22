"use client";

import { useCreditsRateCard } from "@/hooks/use-credits";
import { actionCost, priceUseCases, type ActionCostKey } from "@/lib/action-cost";
import { consolePriceOf } from "@/lib/commerce-console";
import type { ConsolePrice } from "@/components/console/price";

/** Commerce acts whose rate-card row is not in the shared `ACTION_USE_CASES` table (that table is checked against the api's own copy). */
const LOCAL_USE_CASES = {
  /** "Explain my stock": the paid AI diagnosis of stock health. */
  inventoryDiagnosis: ["commerce.inventory.diagnosis"],
  /** One test message in "Try it as a shopper". */
  assistantPreview: ["commerce.assistant"],
  /** Rewrite a promo message's values in the merchant's brand voice. */
  promoRewrite: ["commerce.promo.rewrite"],
  /** PROMOAI: write a suggested promo in the store's voice ("Use this"). */
  promoWrite: ["commerce.promo.write"],
  /** PROMOAI: "More ideas". */
  promoIdeas: ["commerce.promo.ideas"],
} as const;

export type CommercePriceKey = ActionCostKey | keyof typeof LOCAL_USE_CASES;

const isLocal = (k: CommercePriceKey): k is keyof typeof LOCAL_USE_CASES => k in LOCAL_USE_CASES;

/**
 * What a button shows after its verb (rule E3): the figure off the rate card, 0 for free, `{ upTo }` when it varies, undefined while
 * the card has not answered (the button then shows no figure rather than a guess). Never a literal number.
 */
export function useCommercePrice(key: CommercePriceKey): ConsolePrice | undefined {
  const card = useCreditsRateCard();
  const failed = card.isError || (!card.data && !(card.isPending && card.fetchStatus === "fetching"));
  const rows = card.data?.useCases;
  return consolePriceOf(isLocal(key) ? priceUseCases(rows, LOCAL_USE_CASES[key], failed) : actionCost(rows, key, failed));
}
