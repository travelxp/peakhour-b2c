"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { audiencesApi } from "@/lib/api/audiences";

export function useCustomerLists() {
  return useQuery({ queryKey: ["customer-lists"], queryFn: () => audiencesApi.customerLists(), staleTime: 60 * 1000 });
}

/** A free count of who a send would use. Fired by a button, never on mount. */
export function usePreviewCustomerList() {
  return useMutation({ mutationFn: () => audiencesApi.previewCustomerList() });
}

export function useSendCustomerList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; platform: string }) => audiencesApi.sendCustomerList(body),
    // A refusal is recorded too, so the list changes either way.
    onSettled: () => void qc.invalidateQueries({ queryKey: ["customer-lists"] }),
  });
}

/** Refresh now (GH-C): the same rebuild the Monday sweep does. */
export function useRefreshCustomerList() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => audiencesApi.refreshCustomerList(),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["customer-lists"] });
      void qc.invalidateQueries({ queryKey: ["attention"] });
    },
  });
}
