import { flattenMetaIntegration } from "@/lib/integrations-meta";
import type { Connection, ConnectionMap } from "@/lib/api/campaign-plan";

/** The slice of a `/v1/integrations` row the builder reads. */
export interface IntegrationRow {
  provider: string;
  connected?: boolean;
  status?: string;
  account?: { extra?: Record<string, unknown> };
}

const PROVIDER_FOR_CHANNEL = { meta: "meta_ads", google: "google_ads", linkedin: "linkedin_ads", x: "x_ads", tiktok: "tiktok_ads" } as const;

function stateOf(rows: readonly IntegrationRow[], provider: string): Connection {
  const mine = rows.filter((r) => r.provider === provider);
  if (mine.some((r) => r.connected === true)) return "connected";
  if (mine.some((r) => r.status === "needs_reauth")) return "needs_reauth";
  return "absent";
}

/**
 * Which ad channels are connected, from the real integrations list. Meta is one `facebook` row whose ads capability is expanded
 * first (the same rule Connected accounts uses). TikTok is its own `tiktok_ads` row.
 */
export function connectionsFrom(rows: readonly IntegrationRow[]): ConnectionMap {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const flat = flattenMetaIntegration(rows as any[]) as IntegrationRow[];
  return {
    meta: stateOf(flat, PROVIDER_FOR_CHANNEL.meta),
    google: stateOf(flat, PROVIDER_FOR_CHANNEL.google),
    linkedin: stateOf(flat, PROVIDER_FOR_CHANNEL.linkedin),
    x: stateOf(flat, PROVIDER_FOR_CHANNEL.x),
    tiktok: stateOf(flat, PROVIDER_FOR_CHANNEL.tiktok),
  };
}
