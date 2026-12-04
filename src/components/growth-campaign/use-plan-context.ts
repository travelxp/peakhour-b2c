"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { growthApi } from "@/lib/api/growth";
import { growthV2Api, type AdPlatform } from "@/lib/api/growth-v2";
import { useAuth } from "@/providers/auth-provider";
import { useLocale } from "@/hooks/use-locale";
import { useAdvertisingDeclarationStatus } from "@/hooks/use-advertising-declaration-status";
import { connectionsFrom, type IntegrationRow } from "@/lib/campaign-connections";
import type { CampaignPlan, ConnectionMap, PreflightContext } from "@/lib/api/campaign-plan";
import { activeChannels } from "@/lib/api/campaign-plan";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

const PLATFORM_CHANNEL: Record<string, SettingsChannelKey> = { meta: "meta", google_ads: "google", google: "google", linkedin: "linkedin", x: "x" };

/** Real reads the builder needs: connections, declaration, what is left of the monthly limit, campaigns already running, approved ads. */
export function usePlanContext(plan: CampaignPlan | null) {
  const { org } = useAuth();
  const { formatCurrency, formatNumber } = useLocale();
  const integrations = useQuery({ queryKey: ["content-hub-integrations"], queryFn: () => api.get<{ integrations: IntegrationRow[] }>("/v1/integrations"), staleTime: 30_000 });
  const declaration = useAdvertisingDeclarationStatus();
  const channels = useQuery({ queryKey: ["growth-v2", "channels", "month"], queryFn: () => growthV2Api.channels("month"), staleTime: 60_000, retry: false });
  const creatives = useQuery({ queryKey: ["growth-creatives", "approved-by-channel"], queryFn: () => growthApi.listCreatives({ status: ["approved", "deployed"], limit: 100 }), staleTime: 60_000, retry: false });

  const connections: ConnectionMap | null = useMemo(() => (integrations.data ? connectionsFrom(integrations.data.integrations) : null), [integrations.data]);
  // Unknown store currency: undefined, and amounts show as plain numbers (never a guessed "USD").
  const currency = org?.currency || undefined;
  const money = useMemo(() => (currency ? formatCurrency : (n: number) => formatNumber(n, { maximumFractionDigits: 2 })), [currency, formatCurrency, formatNumber]);

  const monthlyLeft = useMemo(() => {
    const p = channels.data?.pacing;
    if (!p || "absent" in p.monthlyCeiling || "absent" in p.spentThisMonth) return null;
    if (p.monthlyCeiling.currency !== p.spentThisMonth.currency) return null;
    return Math.max(0, p.monthlyCeiling.value - p.spentThisMonth.value);
  }, [channels.data]);

  const approvedByChannel = useMemo(() => {
    if (!creatives.data) return null;
    const out: Partial<Record<SettingsChannelKey, number>> = {};
    for (const c of creatives.data.creatives) {
      const k = PLATFORM_CHANNEL[c.platform];
      if (k && c.approvalState === "approved") out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  }, [creatives.data]);

  const overlapping = useMemo(() => {
    if (!plan || !channels.data) return [];
    const mine = new Set(activeChannels(plan));
    return channels.data.campaigns
      .filter((c) => c.status.toLowerCase() === "active" || c.status.toLowerCase() === "running")
      .flatMap((c) => {
        const channel = PLATFORM_CHANNEL[c.platform as AdPlatform];
        return channel && mine.has(channel) ? [{ id: c.id, name: c.name, channel }] : [];
      });
  }, [plan, channels.data]);

  const ctx: PreflightContext = {
    connections: connections ?? {},
    declaration: declaration.isLoading ? "unknown" : declaration.state === "ok" ? "ok" : declaration.state === "unknown" ? "unknown" : (declaration.state as "missing" | "superseded" | "incomplete"),
    monthlyLeft,
    overlapping,
    approvedCreativesByChannel: approvedByChannel,
  };

  return { connections, connectionsLoading: integrations.isPending, connectionsError: integrations.isError, refetchConnections: integrations.refetch, currency, money, ctx };
}
