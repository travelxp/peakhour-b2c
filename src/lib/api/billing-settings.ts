/**
 * Settings > Billing (lane SETGEN): the reads and writes the page makes beside the ones it already had (`use-billing-summary`, `payment-method`).
 *   GET  /v1/billing/subscription          the subscription card in one read: name, price, what it includes, the trial note's dates, add-ons, who bills it, whether this person may cancel.
 *   POST /v1/billing/subscription/cancel   the owner ends it at the end of the paid period (the existing per-product cancel, behind an owner gate).
 *   GET  /v1/billing/invoices              the invoices, newest first, each with what it was for and the tax it charged.
 *   GET  /v1/billing/profile               the invoice details, and the ONE tax number for the business's country.
 *   PUT  /v1/billing/profile               owner or admin saves them.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, API_BASE_URL } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

export interface SubscriptionCardView {
  plan: {
    status: "active" | "trial" | "none";
    name: string;
    amount: number | null;
    currency: string | null;
    interval: "month" | "year" | null;
    renewsAt: string | null;
    trialEndsAt: string | null;
    trialEndedAt: string | null;
    cancelAtPeriodEnd: boolean;
    endsAt: string | null;
    includedPeaks: number | null;
    channel: "shopify" | "web" | "contract" | "trial" | null;
  };
  cancelProductKey: string | null;
  billedBy: "shopify" | "web" | "contract" | "trial" | null;
  startedAt: string | null;
  trialEndedAt: string | null;
  includes: { peaks: number | null; driveGb: number | null; seats: number | null };
  addOns: Array<{ productKey: string | null; name: string; state: string; endsAt: string | null; billedBy?: "shopify" | "web" }>;
  canCancel: boolean;
}

export const SUBSCRIPTION_CARD_KEY = "/v1/billing/subscription";
export const INVOICES_KEY = "/v1/billing/invoices";
export const BILLING_PROFILE_KEY = "/v1/billing/profile";

export interface InvoiceRow {
  _id: string;
  invoiceNumber: string;
  issuedAt: string;
  currency: string;
  grandTotal: string;
  status: string;
  /** What it was for, the line descriptions joined. */
  description: string;
  /** The tax it charged, or null when none was charged. */
  /** `ratePct` is null when the api did not hold a rate for the invoice: the note then names the tax without a percentage. */
  tax: { name: string; ratePct: number | null } | null;
  paid: boolean;
}

export interface BillingProfileView {
  billingProfile: { legalName?: string; gstin?: string; vatId?: string; gstHstNumber?: string; placeOfSupplyState?: string; billingEmail?: string };
  /** The ONE tax number for the business's country: its label ("GSTIN"), what is on file, and the country. Label is null where the country has none (the USA) or no address is set. */
  tax: { country: string | null; label: string | null; number: string | null; /** The registration on file does not match the business's state (the api's words); null when it does. */ notice?: string | null };
}

/** One business's subscription card. Keyed by org and business: the card is the signed-in business's. */
export function useSubscriptionCard() {
  const { org, business, isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [SUBSCRIPTION_CARD_KEY, org?._id ?? null, business?._id ?? null],
    queryFn: () => api.get<SubscriptionCardView>(SUBSCRIPTION_CARD_KEY),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 60_000,
  });
}

export function useInvoices() {
  const { org, isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [INVOICES_KEY, org?._id ?? null],
    queryFn: () => api.get<InvoiceRow[]>(INVOICES_KEY),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
  });
}

export function useBillingProfile() {
  const { org, business, isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [BILLING_PROFILE_KEY, org?._id ?? null, business?._id ?? null],
    queryFn: () => api.get<BillingProfileView>(BILLING_PROFILE_KEY),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 60_000,
  });
}

export function useSaveBillingProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { legalName?: string; taxNumber?: string; vatId?: string; billingEmail?: string }) => api.put<BillingProfileView>(BILLING_PROFILE_KEY, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [BILLING_PROFILE_KEY] });
      // Settings > General reads the legal name and the number from the same profile
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "/v1/dashboard/org" });
    },
  });
}

export function useCancelSubscription() {
  return useMutation({ mutationFn: () => api.post<{ cancelled: boolean; endsAt?: string }>(`${SUBSCRIPTION_CARD_KEY}/cancel`, {}) });
}

/** The invoice's PDF, fetched as a blob with the cookie, so an expired session is a message and not a JSON error in a dead tab. */
export async function fetchInvoicePdf(id: string): Promise<{ ok: true; blob: Blob } | { ok: false; reason: "session" | "failed" }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/billing/invoices/${encodeURIComponent(id)}/pdf`, { credentials: "include" });
    if (!res.ok) return { ok: false, reason: res.status === 401 ? "session" : "failed" };
    return { ok: true, blob: await res.blob() };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
