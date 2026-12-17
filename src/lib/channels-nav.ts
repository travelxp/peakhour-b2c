import { isRecoverableStatus } from "@/lib/integration-card-state";
import { flattenMetaIntegration } from "@/lib/integrations-meta";
import type { ContentHubIntegration } from "@/lib/nav-queries";

/**
 * The providers the sidebar's Channels group lists: those this business holds a connection for, healthy or broken (a broken one stays
 * listed so its page, which says what to fix, is one click away). A provider the api offers this org only as `coming_soon` (TikTok for an
 * org that is not in the preview) is left out, as the Content hub leaves it out. Facebook, Instagram and WhatsApp arrive as capability rows
 * of one Meta connection, so the list is flattened first, exactly as the Content hub does.
 */
export function connectedProviders(integrations: ContentHubIntegration[] | undefined): Set<string> {
  const out = new Set<string>();
  for (const row of flattenMetaIntegration(Array.isArray(integrations) ? integrations : [])) {
    if (row.availability === "coming_soon") continue;
    // `connected` alone says a connection works; a recoverable status (expired, needs reauth, error) says it exists and needs the merchant. A Meta capability
    // row copies the parent Page's status "active" while its own `connected` is false, so "active" is never read as a connection here.
    if (row.connected === true || isRecoverableStatus(row.status)) out.add(row.provider);
  }
  return out;
}

export type ChannelHealth = "ok" | "broken" | "none";

/**
 * The health of one provider's connection for a channel page: "ok" (connected), "broken" (a connection exists but needs the merchant, e.g. an expired
 * login) or "none" (no connection at all). The page shows nothing about a healthy connection; only the other two say anything.
 */
export function channelHealth(integrations: ContentHubIntegration[] | undefined, provider: string): ChannelHealth {
  const row = flattenMetaIntegration(Array.isArray(integrations) ? integrations : []).find((r) => r.provider === provider);
  if (!row) return "none";
  if (isRecoverableStatus(row.status)) return "broken";
  return row.connected === true ? "ok" : "none";
}
