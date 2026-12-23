"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useLocale } from "@/hooks/use-locale";
import type { ConnectionMap } from "@/lib/api/campaign-plan";
import { connectionsFrom, type IntegrationRow } from "@/lib/campaign-connections";

/** Real reads the builder needs: connections, currency and money. The checks before Start come from the api (`planApi.preflight`). */
export function usePlanContext() {
  const { org, business } = useAuth();
  const { formatCurrency, formatNumber } = useLocale();
  const integrations = useQuery({ queryKey: ["content-hub-integrations"], queryFn: () => api.get<{ integrations: IntegrationRow[] }>("/v1/integrations"), staleTime: 30_000 });

  const connections: ConnectionMap | null = useMemo(() => (integrations.data ? connectionsFrom(integrations.data.integrations) : null), [integrations.data]);
  // Unknown store currency: undefined, and amounts show as plain numbers (never a guessed "USD").
  const currency = business?.currency || org?.currency || undefined;
  const money = useMemo(() => (currency ? formatCurrency : (n: number) => formatNumber(n, { maximumFractionDigits: 2 })), [currency, formatCurrency, formatNumber]);

  return { connections, connectionsLoading: integrations.isPending, connectionsError: integrations.isError, refetchConnections: integrations.refetch, currency, money };
}
