"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { invalidateMarginReads } from "@/hooks/commerce-margin-reads";

/**
 * What the store's payment provider keeps from each order (GET/PUT /v1/commerce/settings/payment-fee; OF-6, owner approved 2026-12-23).
 * ★NOT SET IS NOT ZERO: `paymentFeePct: null` means the merchant has not said, and profit says "before payment fees"; 0 is a real answer.
 * `applies` is false for a store that is not a direct storefront (a marketplace's fees are Peakhour's own rate card), with `reason` in words.
 */
export interface PaymentFeeView {
  applies: boolean;
  reason: string | null;
  paymentFeePct: number | null;
  unsetLabel: string;
  /**
   * Who set the fee and when (the Console's read only). `setAt` is null for a fee set before the api held it: the card then shows NO "set" line.
   * `setBy.you`: the viewer set it; else `name` is the teammate's name, or null when it could not be read ("a teammate"). `setBy` null with a `setAt`: only the date is known.
   */
  setAt?: string | null;
  setBy?: { you: boolean; name: string | null } | null;
  /** The store's currency (ISO code), or null when unknown: the example sentence then uses bare numbers. */
  storeCurrency?: string | null;
}

export const PAYMENT_FEE_KEY = "commerce-payment-fee";

export function usePaymentFee() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<PaymentFeeView>({
    queryKey: [PAYMENT_FEE_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<PaymentFeeView>(store.path("/v1/commerce/settings/payment-fee")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry: false,
  });
}

interface FeeSave {
  paymentFeePct: number | null;
  path: string;
  key: unknown[];
}

/** Not optimistic: the api answers what was saved, which goes straight into the card. ★THE STORE IS FIXED AT THE PRESS (path and cache key are snapshotted together), as for the tax rate. */
export function useSetPaymentFee() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const orgId = org?._id ?? null;
  const m = useMutation<PaymentFeeView, Error, FeeSave>({
    mutationFn: ({ paymentFeePct, path }) => api.put<PaymentFeeView>(path, { paymentFeePct }),
    onSuccess: (view, { key }) => {
      qc.setQueryData(key, view);
      return invalidateMarginReads(qc, orgId).then(() => undefined);
    },
  });
  const path = store.path("/v1/commerce/settings/payment-fee");
  const key = [PAYMENT_FEE_KEY, orgId, business?._id ?? null, store.merchantId ?? null];
  return {
    isPending: m.isPending,
    mutate: (paymentFeePct: number | null, opts?: Parameters<typeof m.mutate>[1]) => m.mutate({ paymentFeePct, path, key }, opts),
  };
}
