import type { ActionCost } from "@/lib/action-cost";
import { shownPeaks, shownPeaksUp } from "@/lib/studio-peaks";

/**
 * What "Find sources" will cost, as the button and the confirm say it: a price is shown rounded to the nearest 5 ("up to" rounds UP so it is never below the real figure).
 * `null` when the rate card has not said (loading or no row): the confirm then says where the price lives instead of a number.
 */
export function findPriceWords(cost: ActionCost): string | null {
  if (cost.state === "free") return "free";
  if (cost.state === "priced") return cost.upTo ? `up to ${shownPeaksUp(cost.peaks)} Peaks` : `${shownPeaks(cost.peaks)} Peaks`;
  return null;
}
