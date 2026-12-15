"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { CATALOG_KEY } from "@/hooks/use-commerce-catalog";
import { invalidateMarginReads } from "@/hooks/commerce-margin-reads";

export interface SetCostResult {
  productId: string;
  cleared: boolean;
  variantsUpdated: number | null;
}

/**
 * PUT /v1/commerce/products/:id/cost. `cost` is the plain decimal the merchant typed ("12.50"), or null to clear it (never 0 for "unknown":
 * 0 is a real cost). Not optimistic: the figure only changes once the api has saved it. The api answers 409 on a store whose platform owns the field.
 * ★THE STORE IS FIXED AT THE PRESS: the request path is snapshotted when the button is pressed and travels with the request, so a store switched
 * mid-save never redirects it (react-query hands a running save the latest render's options).
 */
export function useSetProductCost() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  const orgId = org?._id ?? null;
  const m = useMutation<SetCostResult, Error, { productId: string; cost: string | null; path: string }>({
    mutationFn: ({ cost, path }) => api.put<SetCostResult>(path, { cost }),
    // awaited, so the save settles after the table shows the new figure and the missing count; the margin reads follow
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: [CATALOG_KEY, orgId] }), invalidateMarginReads(qc, orgId)]).then(() => undefined),
  });
  return {
    isPending: m.isPending,
    isError: m.isError,
    error: m.error,
    mutate: (v: { productId: string; cost: string | null }, opts?: Parameters<typeof m.mutate>[1]) =>
      m.mutate({ ...v, path: store.path(`/v1/commerce/products/${encodeURIComponent(v.productId)}/cost`) }, opts),
  };
}
