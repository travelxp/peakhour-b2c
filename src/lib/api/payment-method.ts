/**
 * The saved payment method on Settings > Billing (lane a11).
 *   GET  /v1/billing/payment-method          the method and, where the rail says it, the card brand and last 4.
 *   POST /v1/billing/payment-method/replace  owner or admin. Answers the rail's own hosted page; the card is typed there, never here.
 * A rail that cannot replace a card from here answers a typed refusal with a sentence; the page shows that sentence.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface PaymentMethodView {
  method: { gateway: string | null; status: string | null } | null;
  card: { brand: string; last4: string; expMonth: number | null; expYear: number | null } | null;
  canReplace: boolean;
  reason?: string;
}

export const PAYMENT_METHOD_KEY = "/v1/billing/payment-method";

const BRANDS: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", discover: "Discover", diners: "Diners Club", jcb: "JCB", unionpay: "UnionPay", rupay: "RuPay" };

/** "Visa ending 4242, expires 01/2030". Null when the rail did not give a card. */
export function cardLine(card: PaymentMethodView["card"]): string | null {
  if (!card) return null;
  const brand = BRANDS[card.brand.toLowerCase()] ?? card.brand;
  const exp = card.expMonth && card.expYear ? `, expires ${String(card.expMonth).padStart(2, "0")}/${card.expYear}` : "";
  return `${brand} ending ${card.last4}${exp}`;
}

/** The card in two lines, as the Billing row draws it: "Visa ending 4417" and "Expires 08/2028". Null when the rail did not give a card. */
export function cardParts(card: PaymentMethodView["card"]): { title: string; expires: string | null } | null {
  if (!card) return null;
  const brand = BRANDS[card.brand.toLowerCase()] ?? card.brand;
  return { title: `${brand} ending ${card.last4}`, expires: card.expMonth && card.expYear ? `Expires ${String(card.expMonth).padStart(2, "0")}/${card.expYear}` : null };
}

export function usePaymentMethod() {
  return useQuery({ queryKey: [PAYMENT_METHOD_KEY], queryFn: () => api.get<PaymentMethodView>(PAYMENT_METHOD_KEY), staleTime: 60_000, retry: false });
}

export function useReplacePaymentMethod() {
  return useMutation({ mutationFn: () => api.post<{ url: string }>(`${PAYMENT_METHOD_KEY}/replace`, {}) });
}
