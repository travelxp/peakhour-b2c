"use client";

import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/providers/auth-provider";
import { inboxApi, type InboxItem } from "@/lib/api/inbox";
import { LEAD_DRAFT_USE_CASE, leadsApi } from "@/lib/api/leads";
import { CREDITS_KEY, useCreditsRateCard } from "@/hooks/use-credits";
import { peaksPrice } from "@/lib/peaks-price-label";
import { mergeLeads, type LeadRow } from "@/lib/leads";

/**
 * The leads of the active business: LinkedIn lead-form submissions (`kind: lead`) and buying comments (`kind: question`, category lead),
 * both read from `GET /v1/support/inbox`. A failed read is `status: "error"`, never an empty list (rule E1).
 */
export const LEADS_KEY = "console-leads";

/** The apps a comment can be handed to Leads from (Content > Comments). A question from anywhere else is not a comment lead. */
export const COMMENT_LEAD_SOURCES = ["linkedin", "instagram", "facebook", "x"] as const;

/** error when any read failed (rule E1), ok when every read is in, loading otherwise. */
export function commentLeadStatus(forms: { isError: boolean; data?: unknown }, comments: ReadonlyArray<{ isError: boolean; data?: unknown }>): "loading" | "error" | "ok" {
  if (forms.isError || comments.some((q) => q.isError)) return "error";
  return forms.data && comments.every((q) => q.data) ? "ok" : "loading";
}

/** The read size of each leads list. A read that comes back this full may have more behind it: the api sends no cursor, so a full read IS the signal. */
export const LEADS_READ_LIMIT = 100;

export function useLeads() {
  const { business } = useAuth();
  const enabled = Boolean(business?._id);
  const forms = useQuery({ queryKey: [LEADS_KEY, business?._id, "form"], queryFn: () => inboxApi.list({ kind: "lead", limit: LEADS_READ_LIMIT }), enabled, staleTime: 30_000, refetchOnWindowFocus: false });
  // buying comments: only the apps a comment hand-off is made for (never a WhatsApp, website or email question), one read per app so one busy app cannot push another's leads out of the limit
  const comments = useQueries({ queries: COMMENT_LEAD_SOURCES.map((source) => ({ queryKey: [LEADS_KEY, business?._id, "comment", source], queryFn: () => inboxApi.list({ kind: "question", source, limit: LEADS_READ_LIMIT }), enabled, staleTime: 30_000, refetchOnWindowFocus: false })) });
  const status = commentLeadStatus(forms, comments);
  const rows: LeadRow[] = status === "ok" ? mergeLeads(forms.data?.items ?? ([] as InboxItem[]), comments.flatMap((q) => q.data?.items ?? ([] as InboxItem[])), new Date()) : [];
  // Did ANY underlying read stop at its limit? Then a lead that is not in `rows` may only be older, never "gone".
  const capped = [forms.data, ...comments.map((q) => q.data)].some((d) => (d?.items.length ?? 0) >= LEADS_READ_LIMIT);
  return { rows, status, capped, refetch: () => void Promise.all([forms.refetch(), ...comments.map((q) => q.refetch())]) };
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

const apiMessage = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Send a test lead (free): the toast says whether the alert reached anyone, in the api's words. */
export function useTestLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => leadsApi.testLead(),
    onSuccess: (res) => {
      if (res.delivered) toast.success(res.message);
      else toast.warning(res.message);
      void qc.invalidateQueries({ queryKey: [LEADS_KEY] });
    },
    onError: (e) => toast.error(apiMessage(e, "Couldn't send a test lead. Try again in a moment.")),
  });
}

/** Give a lead to a teammate, or take it back (`userId: null`). */
export function useAssignLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, userId }: { id: string; userId: string | null }) => leadsApi.assign(id, userId),
    onSuccess: (res) => {
      toast.success(res.assigneeId ? "Lead assigned." : "Lead taken back.");
      void qc.invalidateQueries({ queryKey: [LEADS_KEY] });
    },
    onError: (e) => toast.error(apiMessage(e, "Couldn't change the owner. Try again in a moment.")),
  });
}

/** What the lead may be worth, typed by a person. */
export function useSetLeadValue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, value }: { id: string; value: number | null }) => leadsApi.setValue(id, value),
    onSuccess: () => {
      toast.success("Saved.");
      void qc.invalidateQueries({ queryKey: [LEADS_KEY] });
    },
    onError: (e) => toast.error(apiMessage(e, "Couldn't save that. Try again in a moment.")),
  });
}

/** The Peaks a reply draft costs, from the rate card; null until it loads or when the row is missing (the button then says so, never a guess). */
export function useLeadDraftPrice(): { label: string | null; loading: boolean } {
  const card = useCreditsRateCard();
  const row = card.data?.useCases.find((u) => u.useCase === LEAD_DRAFT_USE_CASE);
  return { label: row ? peaksPrice(row).label : null, loading: card.isPending };
}

/** PRICED. The draft is only ever text for a person to edit; it is never sent on its own. */
export function useDraftLeadReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => leadsApi.draftReply(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CREDITS_KEY] }),
    onError: (e) => toast.error(apiMessage(e, "Couldn't draft a reply. Nothing was charged.")),
  });
}

export function useSendLeadReply() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => leadsApi.sendReply(id, text),
    onSuccess: () => {
      toast.success("Reply sent by email.");
      void qc.invalidateQueries({ queryKey: [LEADS_KEY] });
    },
    onError: (e) => toast.error(apiMessage(e, "Couldn't send that reply. It was not sent.")),
  });
}

export const LEAD_COMPANIES_KEY = "console-lead-companies";

/** The leads grouped by employer (so the Companies page can say which are already leads). A failed read is `isError`, never an empty list. */
export function useLeadCompanies() {
  const { business } = useAuth();
  return useQuery({ queryKey: [LEAD_COMPANIES_KEY, business?._id], queryFn: () => leadsApi.companies(), enabled: Boolean(business?._id), staleTime: 60_000, refetchOnWindowFocus: false });
}

/** Start a lead from a company (free; nobody is contacted). */
export function useStartLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, domain }: { name: string; domain?: string }) => leadsApi.startFromCompany(name, domain),
    onSuccess: (res) => {
      toast.success(res.created ? "Added to Leads. Nobody was contacted." : "It was already a lead.");
      void qc.invalidateQueries({ queryKey: [LEADS_KEY] });
      void qc.invalidateQueries({ queryKey: [LEAD_COMPANIES_KEY] });
    },
    onError: (e) => toast.error(apiMessage(e, "Couldn't start that lead. Try again in a moment.")),
  });
}

/** The website-form address. Admin only api-side; idempotent. */
export function useSiteForm() {
  return useMutation({ mutationFn: () => leadsApi.siteForm(), onError: (e) => toast.error(apiMessage(e, "Couldn't get the form address. Only an admin can.")) });
}
