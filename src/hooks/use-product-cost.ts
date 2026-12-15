"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { CATALOG_KEY } from "@/hooks/use-commerce-catalog";

export interface SetCostResult {
  productId: string;
  cleared: boolean;
  variantsUpdated: number | null;
}

/**
 * PUT /v1/commerce/products/:id/cost. `cost` is the plain decimal the merchant typed ("12.50"), or null to clear it (never 0 for "unknown":
 * 0 is a real cost). Not optimistic: the figure only changes once the api has saved it. The api answers 409 on a store whose platform owns the field.
 */
export function useSetProductCost() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  const orgId = org?._id ?? null;
  return useMutation<SetCostResult, Error, { productId: string; cost: string | null }>({
    mutationFn: ({ productId, cost }) => api.put<SetCostResult>(store.path(`/v1/commerce/products/${encodeURIComponent(productId)}/cost`), { cost }),
    // awaited, so the save settles after the table shows the new figure and the missing count
    onSuccess: () => qc.invalidateQueries({ queryKey: [CATALOG_KEY, orgId] }),
  });
}
