"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { presenceApi } from "@/lib/api/presence";
import { useListingQuery } from "@/hooks/use-presence-listing";
import { useNameAsk } from "@/hooks/use-name-ask";
import {
  connectedNetworks,
  drawsListing,
  drawsReviews,
  locationSwitcher,
  networkSwitcher,
  presenceCapabilitiesQueryKey,
  unreadableNetworks,
} from "@/lib/presence-panels";
import { drawsPhotos } from "@/lib/presence-photos";

/**
 * Which network and which listing every Presence page is about.
 *
 * It is the logic that used to sit at the top of one 12-block Presence page, moved here so the four sub-pages (Home, Listing, Reviews,
 * Requests) judge the same network and place. The choice now lives in the address (`?network=` and `?location=`), so a reload or a shared link
 * keeps it. ★NO NETWORK IS NAMED HERE: the networks, their words and what each can do come from `/v1/presence/capabilities`.
 *
 * Nothing below the connect cards is read until the capabilities and the connection statuses have settled (`panelsReady`), so no panel flashes one
 * network and then another.
 */
export function usePresenceScope() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const chosenNetwork = params?.get("network") ?? undefined;
  const chosen = params?.get("location") ?? undefined;

  const setParams = useCallback(
    (next: Record<string, string | undefined>) => {
      const p = new URLSearchParams(params?.toString() ?? "");
      for (const [k, v] of Object.entries(next)) {
        if (v === undefined) p.delete(k);
        else p.set(k, v);
      }
      const qs = p.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const capsQ = useQuery({
    queryKey: presenceCapabilitiesQueryKey,
    queryFn: () => presenceApi.capabilities(),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
  });
  const networks = capsQ.data?.items ?? [];
  const statusQs = useQueries({
    queries: networks.map((n) => ({
      queryKey: ["integration-status", n.network],
      queryFn: () => api.get<{ status?: string }>(`/v1/integrations/${n.network}/status`),
      refetchOnWindowFocus: false,
    })),
  });
  const statusOf = (network: string) => statusQs[networks.findIndex((n) => n.network === network)]?.data?.status;
  const baseReady = !capsQ.isPending && statusQs.every((q) => !q.isPending);
  const connected = connectedNetworks(networks, statusOf);
  const defaultQ = useListingQuery(undefined, undefined, baseReady && connected.length >= 2);
  const panelsReady = baseReady && (connected.length < 2 || !defaultQ.isPending);
  const netSwitcher = networkSwitcher(connected, chosenNetwork, defaultQ.data?.connection?.network);
  const soleNetwork = connected.length === 1 ? connected.at(0) : networks.length === 1 ? networks.at(0) : undefined;
  const aboutNetwork = netSwitcher ? connected.find((n) => n.network === netSwitcher.value) : soleNetwork;
  const panelNetwork = aboutNetwork?.network;
  const nameAsk = useNameAsk(aboutNetwork);
  const unreadable = unreadableNetworks(networks, statusQs);
  // The list of listings always comes from the default read of that network, so a stale choice falls back to the first listing.
  const listAnswer = useListingQuery(undefined, panelNetwork, panelsReady);
  const switcher = locationSwitcher(listAnswer.data?.connection?.locations, chosen);
  const location = switcher?.value;
  const panelLocation = switcher && !switcher.isDefault ? switcher.value : undefined;
  const listingOn = drawsListing(aboutNetwork);

  return {
    capsQ,
    networks,
    unreadable,
    panelsReady,
    netSwitcher,
    switcher,
    aboutNetwork,
    panelNetwork,
    fallbackLabel: aboutNetwork?.label ?? null,
    location,
    panelLocation,
    nameAsk,
    reviewsOn: drawsReviews(aboutNetwork),
    listingOn,
    editOn: listingOn && aboutNetwork?.capabilities.edit !== false,
    photosOn: listingOn && drawsPhotos(aboutNetwork),
    listAnswer,
    chooseNetwork: (value: string) => setParams({ network: value, location: undefined }),
    chooseLocation: (value: string) => setParams({ location: value }),
  };
}

export type PresenceScope = ReturnType<typeof usePresenceScope>;
