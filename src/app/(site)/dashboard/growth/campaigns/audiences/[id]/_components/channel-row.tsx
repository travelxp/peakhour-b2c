"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChannelLogoStack } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { audienceLibraryApi, type AudienceSet } from "@/lib/api/audiences";
import { refreshability, shouldAskOnMount } from "@/lib/audience-library-rules";
import { CHANNEL_LOGOS, channelName, channelRowView, type Asking } from "@/lib/audience-channel-row";

/**
 * One line of "Can each channel reach them?": the channel, its size and what it matched, the fit word, and the one button that fits.
 *
 * ★SAME QUERIES AND SAME RULES AS THE CARD IT REPLACES (G3), only the shape changed. It asks on open only when the answer is already paid
 * for (`shouldAskOnMount`: a stale entry is a cache read only when the api cannot re-resolve it), the forced check cancels an in-flight
 * focus refetch first and renders ITS OWN answer, and a failure is said out loud. The business is in the query key.
 * ★CHECKING SPENDS NO AD BUDGET, and the page says so once above the rows.
 * ★A VIEWER SEES THE ANSWER AND NO CHECK BUTTON: a check can take an org-wide rate-limit token.
 */
export function ChannelRow({ set, platform, canCheck }: { set: AudienceSet; platform: string; canCheck: boolean }) {
  const { business } = useAuth();
  const queryClient = useQueryClient();
  const known = set.channels.find((c) => c.platform === platform);
  const [asked, setAsked] = useState(() => shouldAskOnMount(known));
  const [refreshing, setRefreshing] = useState(false);
  const queryKey = ["audience-resolution", business?._id ?? "none", set.id, platform] as const;
  const resolution = useQuery({
    queryKey,
    queryFn: () => audienceLibraryApi.getResolution(set.id, platform),
    enabled: asked,
    staleTime: 5 * 60_000,
    retry: false,
  });

  async function check() {
    if (!asked) {
      setAsked(true);
      return;
    }
    setRefreshing(true);
    try {
      await queryClient.cancelQueries({ queryKey });
      const fresh = await audienceLibraryApi.getResolution(set.id, platform, { refresh: true });
      queryClient.setQueryData(queryKey, fresh);
      void queryClient.invalidateQueries({ queryKey: ["audience-set"] });
      void queryClient.invalidateQueries({ queryKey: ["audience-sets"] });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      toast.error(code === "RATE_LIMITED" ? "We're still working out the last one. Give it a moment." : `We couldn't ask ${channelName(platform)} again just now. Nothing was changed.`);
    } finally {
      setRefreshing(false);
    }
  }

  const asking: Asking = refreshing || (asked && resolution.isPending) ? { state: "pending" } : !asked ? { state: "idle" } : resolution.isError ? { state: "error", code: resolution.error instanceof ApiError ? resolution.error.code : undefined } : resolution.data ? { state: "answer", data: resolution.data } : { state: "idle" };
  // a set read off a campaign has no description to re-ask from, and an entry a person built is never re-derived
  const rematerialisable = resolution.data?.available ? resolution.data.rematerialisable : (known?.rematerialisable ?? (set.hypothesis?.attributes?.length ?? 0) > 0);
  const refreshable = !(resolution.data?.available && !refreshability(resolution.data.resolution, { rematerialisable }).canRefresh);
  const view = channelRowView({ platform, known, asking, canCheck: canCheck && rematerialisable && refreshable });
  // ★WHEN A ROW CANNOT BE CHECKED AGAIN, SAY WHY rather than leave a missing button to be guessed at ("you built this one by hand", "read off a campaign").
  const why = known || resolution.data?.available ? (resolution.data?.available ? refreshability(resolution.data.resolution, { rematerialisable }) : refreshability({}, { rematerialisable })).reason : undefined;

  return (
    <div className="flex flex-wrap items-center gap-3 border-t px-4 py-3 first:border-t-0" data-platform={platform} aria-busy={asking.state === "pending"}>
      <ChannelLogoStack channels={CHANNEL_LOGOS[platform] ?? [platform]} />
      <span className="min-w-0 flex-1 basis-56">
        <b className="block text-sm font-medium">{view.title}</b>
        <span className="block text-xs text-muted-foreground" role={asking.state === "pending" ? "status" : undefined}>
          {view.detail}
        </span>
        {why ? <span className="block text-xs text-muted-foreground">{why}</span> : null}
      </span>
      {view.fit ? <StatusPill tone={view.fit.tone}>{view.fit.label}</StatusPill> : null}
      {view.action === "connect" || view.action === "reconnect" ? (
        <span className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link href="/dashboard/integrations">{view.action === "connect" ? `Connect ${channelName(platform)}` : "Reconnect"}</Link>
          </Button>
          {/* ★THE PERSON LEAVES TO CONNECT AND COMES BACK: nothing here would notice, so they say so. */}
          {canCheck ? (
            <Button size="sm" variant="outline" onClick={() => void resolution.refetch()} disabled={refreshing || resolution.isFetching}>
              I&apos;ve done that, check again
            </Button>
          ) : null}
        </span>
      ) : view.action ? (
        <Button size="sm" variant={view.action === "check" ? "default" : "outline"} onClick={() => (view.action === "try_again" ? void resolution.refetch() : void check())} disabled={refreshing}>
          {view.action === "check" ? "Check" : view.action === "check_again" ? "Check again" : "Try again"}
        </Button>
      ) : null}
    </div>
  );
}
