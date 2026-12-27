"use client";

import { useDebounced } from "@/hooks/use-debounced";

export { useDebounced };
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { presenceChangesApi } from "@/lib/api/presence-changes";
import { presenceEditApi } from "@/lib/api/presence-edit";
import { presenceApi } from "@/lib/api/presence";
import {
  categoryQueryReady,
  outcomesRefetchMs,
  outcomesStaleTime,
  outcomeSignature,
  outcomeSlot,
  presenceEditKeys,
  wantsOutcomes,
  waitingHolidayChanges,
  type CapabilitiesResponse,
  type ChangeCardData,
  type OutcomeSlot,
  type HolidayMode,
  type ProposeBody,
} from "@/lib/presence-edit";

/** What each network can write, whether writes are switched on, and what this person's role can do. */
export function useEditCapabilities() {
  return useQuery({
    queryKey: presenceEditKeys.capabilities,
    queryFn: () => presenceEditApi.capabilities(),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

/** The proposals and history for one listing. Refreshes while something is on its way, so a state does not go stale on screen. */
export function useListingChanges(listingId: string | undefined) {
  return useQuery({
    queryKey: presenceEditKeys.changes(listingId ?? ""),
    queryFn: () => presenceEditApi.changes(listingId as string),
    enabled: !!listingId,
    staleTime: 15_000,
    refetchInterval: (q) => {
      const live = q.state.data?.items.some((c) => c.status === "approved" || c.status === "applying" || c.status === "submitted");
      return live ? 20_000 : false;
    },
  });
}

/**
 * What followed the listing's newest live changes (PE-13): ONE request, made once for the list and not per card, only when a live change on a
 * network that declares figures is in it. It is keyed on `outcomeSignature` (so any path that moves a change asks again), keeps the last answer
 * on screen while the next is read, polls while an answer says "check back", and may retry. Returns a lookup for the cards.
 */
export function useChangeOutcomes(listingId: string | undefined, changes: readonly ChangeCardData[] | undefined, caps: CapabilitiesResponse | undefined) {
  const q = useQuery({
    queryKey: presenceEditKeys.outcomes(listingId ?? "", outcomeSignature(changes, caps)),
    queryFn: () => presenceEditApi.outcomes(listingId as string),
    enabled: !!listingId && wantsOutcomes(changes, caps),
    staleTime: (query) => outcomesStaleTime(query.state.data),
    refetchInterval: (query) => outcomesRefetchMs(query.state.data),
    placeholderData: keepPreviousData,
    retry: 1,
    refetchOnWindowFocus: false,
  });
  return {
    slotFor: (change: Pick<ChangeCardData, "id" | "status" | "network">): OutcomeSlot =>
      outcomeSlot(change, caps, { data: q.data, isError: q.isError, isPlaceholderData: q.isPlaceholderData, retry: () => void q.refetch() }),
  };
}

export function useHolidayOffers(listingId: string | undefined, network: string | undefined) {
  return useQuery({
    queryKey: presenceEditKeys.offers(listingId ?? "", network ?? ""),
    queryFn: () => presenceEditApi.holidayOffers(listingId as string, network as string),
    enabled: !!listingId && !!network,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** "Keep the network's version": the listing the page reads changes, so every listing read is asked again. */
export function useKeepNetworkChange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: Parameters<typeof presenceApi.keepNetworkChange>[0]) => presenceApi.keepNetworkChange(b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["presence", "listing"] }),
  });
}

/**
 * The network's category list for what has been typed. Held for a day on this side too (the api caches as well), and only asked once
 * enough has been typed.
 */
export function useCategorySearch(listingId: string | undefined, network: string | undefined, typed: string) {
  const q = useDebounced(typed.trim());
  return useQuery({
    queryKey: presenceEditKeys.categories(listingId ?? "", network ?? "", q),
    queryFn: () => presenceEditApi.categories(listingId as string, network as string, q),
    enabled: !!listingId && !!network && categoryQueryReady(q),
    staleTime: 24 * 3_600_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function usePresenceEditMutations(listingId: string | undefined) {
  const qc = useQueryClient();
  // ★SAVE IS THE APPROVAL FOR AN OWNER OR ADMIN: one call proposes and approves. An editor's call is the plain proposal (the api would refuse `send` from them).
  const canApprove = useEditCapabilities().data?.can?.approve === true;
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: presenceEditKeys.changes(listingId ?? "") });
    // every network's offers for this listing: the key prefix stops at the listing
    await qc.invalidateQueries({ queryKey: ["presence", "edit", "offers", listingId ?? ""] });
    // The "Your listing" panel above reads the same listing a live change rewrites.
    await qc.invalidateQueries({ queryKey: ["presence", "listing"] });
  };
  return {
    propose: useMutation({ mutationFn: (b: ProposeBody) => presenceEditApi.propose(canApprove ? { ...b, send: true } : b), onSuccess: refresh }),
    approve: useMutation({ mutationFn: (id: string) => presenceChangesApi.approve(id), onSuccess: refresh }),
    reject: useMutation({ mutationFn: (id: string) => presenceChangesApi.reject(id), onSuccess: refresh }),
    undo: useMutation({ mutationFn: (id: string) => presenceEditApi.undo(id), onSuccess: refresh }),
    acceptOffer: useMutation({ mutationFn: (b: Parameters<typeof presenceEditApi.proposeOffer>[0]) => presenceEditApi.proposeOffer(b), onSuccess: refresh }),
    setTimeZone: useMutation({ mutationFn: (b: Parameters<typeof presenceEditApi.setTimeZone>[0]) => presenceEditApi.setTimeZone(b), onSuccess: refresh }),
    dismissOffer: useMutation({ mutationFn: (b: Parameters<typeof presenceEditApi.dismissOffer>[0]) => presenceEditApi.dismissOffer(b), onSuccess: refresh }),
  };
}

/** The five request groups with counts, plus what the network changed by itself. Polls while something is on its way. */
export function useRequests(listingId: string | undefined) {
  return useQuery({
    queryKey: presenceEditKeys.requests(listingId ?? ""),
    queryFn: () => presenceEditApi.requests(listingId as string),
    enabled: !!listingId,
    staleTime: 15_000,
    refetchInterval: (q) => ((q.state.data?.counts.with_network ?? 0) > 0 ? 20_000 : false),
  });
}

/** "Send holiday hours": Off, Ask me first or Send by itself. Anyone may read it; only an owner or admin may set it. */
export function useHolidayAutonomy() {
  return useQuery({ queryKey: presenceEditKeys.holidayAutonomy, queryFn: () => presenceEditApi.holidayAutonomy(), staleTime: 60_000, refetchOnWindowFocus: false });
}

/** Holiday hours waiting for approval in every place (the holiday set card approves them in one action). */
export function useWaitingHoliday(enabled: boolean) {
  return useQuery({ queryKey: ["presence", "edit", "holiday-waiting"], queryFn: async () => waitingHolidayChanges((await presenceEditApi.openChanges()).items), enabled, staleTime: 30_000, refetchOnWindowFocus: false });
}

export function useHolidaySet(listingId: string | undefined) {
  const qc = useQueryClient();
  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: presenceEditKeys.changes(listingId ?? "") }),
      qc.invalidateQueries({ queryKey: presenceEditKeys.requests(listingId ?? "") }),
      qc.invalidateQueries({ queryKey: ["presence", "edit", "offers"] }),
      qc.invalidateQueries({ queryKey: ["presence", "edit", "holiday-waiting"] }),
      qc.invalidateQueries({ queryKey: ["presence", "listing"] }),
    ]);
  };
  return {
    setMode: useMutation({ mutationFn: (mode: HolidayMode) => presenceEditApi.setHolidayAutonomy(mode), onSuccess: () => qc.invalidateQueries({ queryKey: presenceEditKeys.holidayAutonomy }) }),
    prepare: useMutation({ mutationFn: (b: Parameters<typeof presenceEditApi.holidayPrepare>[0]) => presenceEditApi.holidayPrepare(b), onSuccess: refresh }),
    approve: useMutation({ mutationFn: (ids: string[]) => presenceEditApi.holidayApprove(ids), onSuccess: refresh }),
  };
}

/** The words the listing's own text does not use. Free and deterministic: no model runs. */
export function useUncoveredWords(location: string | undefined, network: string | undefined, enabled = true) {
  return useQuery({ queryKey: ["presence", "score", "words", location ?? "", network ?? ""], queryFn: () => presenceEditApi.words(location, network), enabled, staleTime: 5 * 60_000, refetchOnWindowFocus: false });
}

export function useSuggestDescription(listingId: string | undefined) {
  return useMutation({ mutationFn: (network?: string) => presenceEditApi.suggestDescription(listingId as string, network) });
}

/** Last year's figure for one holiday-hours change (null: nothing honest to say). Only asked for a holiday change. */
export function useHolidayWhy(changeId: string, enabled: boolean) {
  return useQuery({ queryKey: ["presence", "changes", "holiday-why", changeId], queryFn: async () => (await presenceEditApi.holidayWhy([changeId])).items[changeId] ?? null, enabled, staleTime: 5 * 60_000, refetchOnWindowFocus: false });
}
