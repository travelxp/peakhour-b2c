"use client";

import { useQuery } from "@tanstack/react-query";
import { planApi } from "@/lib/api/campaign-plan";
import { specByChannel, type SpecMap } from "@/lib/channel-settings-spec";

/** The settings every channel offers, from the api. Static for a deploy, so it is cached for the session. */
export function useChannelSettingsSpec(): { spec: SpecMap; isPending: boolean; isError: boolean; refetch: () => void } {
  const q = useQuery({ queryKey: ["growth-plan-settings-spec"], staleTime: 60 * 60_000, retry: 1, queryFn: () => planApi.settingsSpec() });
  return { spec: specByChannel(q.data), isPending: q.isPending, isError: q.isError, refetch: () => void q.refetch() };
}
