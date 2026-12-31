import { endingSentence, type EndingQuote } from "@/lib/discount-ending";
import type { BillingInterval } from "@/lib/billing-terms";

export default function EndingLine({ quote, currency, interval }: { quote: EndingQuote; currency: string; interval: BillingInterval }) {
  const words = endingSentence(quote, currency, interval);
  return words ? <p className="mt-1 text-xs">{words}</p> : null;
}
