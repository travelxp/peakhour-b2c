"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { inboxApi, type InboxItem } from "@/lib/api/inbox";
import { mergeLeads, type LeadRow } from "@/lib/leads";

/**
 * The leads of the active business: LinkedIn lead-form submissions (`kind: lead`) and buying comments (`kind: question`, category lead),
 * both read from `GET /v1/support/inbox`. A failed read is `status: "error"`, never an empty list (rule E1).
 */
export const LEADS_KEY = "console-leads";

export function useLeads() {
  const { business } = useAuth();
  const enabled = Boolean(business?._id);
  const forms = useQuery({ queryKey: [LEADS_KEY, business?._id, "form"], queryFn: () => inboxApi.list({ kind: "lead", limit: 100 }), enabled, staleTime: 30_000, refetchOnWindowFocus: false });
  const comments = useQuery({ queryKey: [LEADS_KEY, business?._id, "comment"], queryFn: () => inboxApi.list({ kind: "question", source: "linkedin", limit: 100 }), enabled, staleTime: 30_000, refetchOnWindowFocus: false });
  const status: "loading" | "error" | "ok" = forms.isError || comments.isError ? "error" : forms.data && comments.data ? "ok" : "loading";
  const rows: LeadRow[] = status === "ok" ? mergeLeads(forms.data?.items ?? ([] as InboxItem[]), comments.data?.items ?? ([] as InboxItem[]), new Date()) : [];
  return { rows, status, refetch: () => void Promise.all([forms.refetch(), comments.refetch()]) };
}

/** I'm on it (in_review), Done (resolved) and Not a lead (closed with a note). */
export function useLeadStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: "in_review" | "resolved" | "closed"; note?: string }) => inboxApi.setStatus(id, status, note),
    onSuccess: (res) => {
      toast.success(res.status === "in_review" ? "Marked as being handled." : res.status === "closed" ? "Closed as not a lead." : "Done.");
      void qc.invalidateQueries({ queryKey: [LEADS_KEY] });
    },
    onError: () => toast.error("Couldn't update the lead. Try again in a moment."),
  });
}
