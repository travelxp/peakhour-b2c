"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/providers/auth-provider";
import { PLAN_DRAFTS_EVENT, PlanDraftStore, parsePlans, type CampaignPlan } from "@/lib/api/campaign-plan";

function subscribe(cb: () => void) {
  window.addEventListener(PLAN_DRAFTS_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(PLAN_DRAFTS_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** The drafts saved on this device for the signed-in business. Empty on the server and before a business is chosen. */
export function usePlanDrafts(): { store: PlanDraftStore | null; drafts: CampaignPlan[]; ready: boolean } {
  const { business } = useAuth();
  const businessId = business?._id;
  const store = useMemo(() => (businessId ? new PlanDraftStore(businessId) : null), [businessId]);
  const getSnapshot = useCallback(() => store?.raw() ?? "", [store]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const drafts = useMemo(() => parsePlans(raw), [raw]);
  return { store, drafts, ready: !!store };
}
