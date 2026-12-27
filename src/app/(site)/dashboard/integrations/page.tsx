"use client";

import { GoogleStatusNotice, GOOGLE_STATUS_PROVIDERS } from "./_components/google-status-notice";
import { useMeasurementHealthQuery } from "@/components/growth/use-measurement-health-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { invalidateLinkedInContentQueries } from "@/lib/linkedin-cache";
import { integrationsListQuery } from "@/lib/nav-queries";
import { api, ApiError, API_BASE_URL } from "@/lib/api";
import { ErrorState, LoadingState } from "@/components/console/page-states";
import { groupAccounts } from "@/lib/integrations-groups";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { DM_STATUS_KEY } from "@/lib/meta-dm";
import { XDmConnect } from "@/components/integrations/x-dm-connect";
import { XPostingCard } from "@/components/integrations/x-posting-card";
import dynamic from "next/dynamic";
import { tiktokAdvertisers, tiktokAdvertisersTruncated, tiktokConnectionPresent } from "@/lib/tiktok-tracking";
import { WordPressImagesCard } from "@/components/integrations/wordpress-images-card";
import { WordPressBusinessCard } from "@/components/integrations/wordpress-business-card";
import { WordPressConnectModal } from "@/components/integrations/wordpress-connect-modal";
import { MeasurementHealthPanel } from "@/components/growth/measurement-health-panel";
import { affectsMeasurementHealth } from "@/lib/measurement-health";
import { Card } from "@/components/ui/card";
import { DataToolbar, DataToolbarSearch } from "@/components/molecules/data-table/data-toolbar";
import { AlertCircle } from "lucide-react";
import { flattenMetaIntegration as flattenMetaIntegrationBase, metaSharedAccountNote, resolveProvider, isMetaVirtual, metaActionPurpose, metaCardsDisconnectedBy, metaGrantNote, metaLoginPurposeFor, withMetaLoginPurpose, type MetaLoginInfo } from "@/lib/integrations-meta";
import { Integration } from "./_components/shared";
import { AppStoreConnectConnectModal, AppsFlyerConnectModal, BeehiivConnectModal, PlayConsoleConnectModal, WhatsAppConnectModal } from "./_components/connect-modals";
import { stripReturnParams } from "@/lib/strip-return-params";
import { OverseasAckDialog } from "@/components/integrations/overseas-ack-dialog";
import { ACK_UNAVAILABLE_MESSAGE, ACK_REDIRECT_PARAMS, ackPromptFor, ackPromptForRedirect, isAckRequiredRedirect, withOverseasAck } from "@/lib/overseas-ack";
import { IntegrationRow } from "./_components/integration-row";
import { isRecoverableStatus } from "@/lib/integration-card-state";
import { groupCount } from "@/lib/integrations-row";
import type { MetaPublishAnswer } from "@/lib/channel-connection";
import { ConnectTargetDialog } from "@/components/integrations/connect-target-dialog";
import { formatProviderName } from "@/lib/provider-names";

// Lazy: the integrations page is near its bundle budget, and the card only draws for a connected TikTok Ads row.
const TikTokTrackingCard = dynamic(() => import("@/components/integrations/tiktok-tracking-card").then((m) => m.TikTokTrackingCard), { ssr: false });

// Meta capability flattening lives in src/lib/integrations-meta.ts so the
// channels hub at /dashboard/content shares the same logic.

function flattenMetaIntegration(integrations: Integration[]): Integration[] {
  const flat = flattenMetaIntegrationBase<Integration>(integrations, (item, card) => {
    const extra = item.account?.extra || {};
    const info: MetaLoginInfo = { metaLogin: item.metaLogin, metaConnections: item.metaConnections };
    return {
      name: card.name,
      description: card.description,
      grantNote: metaGrantNote(card.virtualProvider, item.metaLogin, metaActionPurpose(info, card.virtualProvider)),
      category: card.category,
      account: item.connected
        ? {
            ...item.account!,
            name: card.getResourceSummary(extra) || item.account!.name,
          }
        : undefined,
      group: "meta",
      groupDisplayName: "Meta",
      subLabel: null,
    } as Partial<Integration>;
  });
  // Each Meta card's Disconnect copy names what STAYS connected, so it needs
  // the other Meta cards' state — known only once all four are flattened.
  const connectedMeta = flat.filter((i) => isMetaVirtual(i.provider) && i.connected).map((i) => i.provider);
  return flat.map((i) => (isMetaVirtual(i.provider) ? { ...i, metaConnectedCards: connectedMeta } : i));
}

/**
 * Translate a structured ApiError from /v1/integrations/:provider/repair-webhook
 * into user-actionable copy. The api's raw messages ("X returned no
 * webhook config — check provider logs") are ops-speak — users can't
 * "check provider logs" and "missing something — check logs / Dismiss"
 * leaves them stranded. Codes are stable per the route's fail() returns
 * in peakhour-api src/v1/integrations/routes.ts.
 *
 * The translation always names the concrete next step the user CAN take.
 * For most repair-failed cases that's "disconnect + reconnect" — the
 * underlying problem is almost always a stale credential or a
 * provider-side revocation, both of which the OAuth reconnect path
 * fixes cleanly.
 */
function friendlyRepairWebhookError(err: ApiError, providerLabel: string): string {
  switch (err.code) {
    case "REPAIR_NOT_SUPPORTED":
      return `${providerLabel} doesn't support automatic webhook repair. Please contact support.`;
    case "PROVIDER_NOT_FOUND":
      return `We don't recognise the ${providerLabel} integration. Please refresh the page and try again.`;
    case "NOT_CONNECTED":
      return `${providerLabel} isn't connected. Connect it from this page first.`;
    case "NO_CREDENTIALS":
      return `${providerLabel}'s credentials are missing. Disconnect and reconnect ${providerLabel} to restore access.`;
    case "REPAIR_FAILED":
      return `We couldn't re-register the ${providerLabel} webhook automatically. Disconnect and reconnect ${providerLabel} — that usually fixes it.`;
    default:
      // Fall back to the api's message, but lead with the providerLabel
      // so the user knows what failed.
      return `${providerLabel} webhook repair failed: ${err.message}`;
  }
}

/**
 * Post-connect landing for OAuth started from THIS page. Passed to the api
 * as `?returnTo=` and honoured by the callback, which otherwise dumps every
 * provider on /dashboard/settings — the redirect that made "reconnect
 * LinkedIn Ads" end two clicks away from the ads surface that needed it.
 *
 * A surface that sends the user here to reconnect (the Boost dialog, the
 * LinkedIn ads panel) passes its OWN path as `?returnTo=`; we forward that
 * so the round trip ends where the user actually was. Validated, not
 * trusted: the api re-checks it too, but a bad value should never make it
 * into an authorize URL in the first place.
 */
const DEFAULT_RETURN_TO = "/dashboard/integrations";

function safeReturnTo(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_RETURN_TO;
  const value = raw.trim();
  if (
    value.length === 0 ||
    value.length > 256 ||
    !value.startsWith("/dashboard/") ||
    value.includes("\\") ||
    value.includes("://") ||
    value.includes("#")
  ) {
    return DEFAULT_RETURN_TO;
  }
  // Kept in step with the api's safeReturnToPath ON PURPOSE. Anything the
  // api rejects but we forward gets silently dropped there, and the user
  // lands on /dashboard/settings — the exact behaviour this whole feature
  // exists to remove, with no diagnostic anywhere. Two rules matter here:
  //   • printable ASCII only — a non-Latin-1 code point makes the api's
  // Location header an invalid ByteString, which throws AFTER the
  // connection is written and reports a success as an error;
  //   • no dot segments — "/dashboard/../x" passes a prefix check and then
  // resolves out of /dashboard/ in the browser.
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) return DEFAULT_RETURN_TO;
  }
  const pathname = value.split("?", 1)[0];
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return DEFAULT_RETURN_TO;
  }
  if (decoded.split("/").some((seg) => seg === "." || seg === "..")) {
    return DEFAULT_RETURN_TO;
  }
  return value;
}

export default function IntegrationsPage() {
  const { org, business } = useAuth();
  const searchParams = useSearchParams();
  const returnTo = safeReturnTo(searchParams?.get("returnTo"));
  /** Provider the incoming returnTo was about, if the CTA named one.
   *  Scoping matters: a user who came here to reconnect LinkedIn Ads and
   *  then also connects Instagram must not be sent to the LinkedIn Ads hub
   *  with "Instagram connected." */
  const returnFor = searchParams?.get("returnFor") ?? null;
  const queryClient = useQueryClient();
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  // The api's "can a post be sent" answer for Facebook and Instagram, read with the list: the rows' pills say why a working login cannot post.
  const [metaPublish, setMetaPublish] = useState<MetaPublishAnswer | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // The list itself could not be read: that is an error with Try again, never an empty list (rule E1).
  const [loadFailed, setLoadFailed] = useState(false);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [repairingWebhook, setRepairingWebhook] = useState<string | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<{ message: string; hasErrors: boolean } | null>(null);
  const [connectModal, setConnectModal] = useState<string | null>(null);
  // A connect waiting on the overseas acknowledgement (TikTok for an Indian
  // business). `ackOpen` closes the dialog while `ackPending` keeps its
  // version, so Radix runs its close and returns focus to the Connect button.
  const [ackPending, setAckPending] = useState<{ provider: string; version: string; targetConfirmed: boolean } | null>(null);
  const [ackOpen, setAckOpen] = useState(false);
  // An OAuth connect waiting for the "Connect X to <business> in <org>?" confirm (CX-1).
  const [targetPending, setTargetPending] = useState<{ provider: string; authType: string; ackVersion?: string } | null>(null);
  // No connect continues across a business switch: the rows, the overseas
  // acknowledgement and the Meta purpose here belong to the OLD business (CX-1).
  const businessId = business?._id ?? null;
  const lastBusinessId = useRef(businessId);
  useEffect(() => {
    if (lastBusinessId.current === businessId) return;
    lastBusinessId.current = businessId;
    setTargetPending(null);
    setAckPending(null);
    setAckOpen(false);
  }, [businessId]);
  const ackRedirect = isAckRequiredRedirect(searchParams);
  const ackAsked = useRef(false);
  // The mount effect's fetch, shared with the ack redirect handler.
  const initialRows = useRef<Promise<Integration[] | null> | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Filter state
  const [search, setSearch] = useState("");

  // ★KEYED ON THE BUSINESS TOO, NOT JUST THE ORG. This list is per-business in
  // two ways now: connections have always been scoped (orgId, businessId), and
  // since the business-scoped invitation work `availability` is as well — an
  // integration can be invited to ONE business of an org. But the page holds
  // its list in useState behind a bare `api.get`, outside TanStack, so
  // `switchBusiness`'s blanket `queryClient.clear()` never reaches it; and the
  // only dependency was `org._id`, which a business switch does not change.
  // Switching A → B therefore left business A's answer on screen: a Connect
  // button on an integration B was never invited to, or "coming soon" on one
  // it was. Harmless while availability was org-derived; wrong the moment it
  // stopped being.
  useEffect(() => {
    if (!org) return;
    // The first read paints from the cache a nav-link prefetch warmed (lib/nav-prefetch.ts), then revalidates.
    initialRows.current = loadIntegrations({ allowCached: true });
  }, [org?._id, business?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ★THE GOOGLE ROWS' "Last checked" IS STAMPED BY THE HEALTH READ, which finishes AFTER this list was read. When a read lands that began after this page opened
  // (first visit, or Try again on the Google notice), read the list again so the rows show it. The same query the health panel and the notice share, so no extra Google call.
  const health = useMeasurementHealthQuery();
  const openedAt = useRef(Date.now());
  const healthReadAt = health.dataUpdatedAt;
  useEffect(() => {
    if (!org || !healthReadAt || healthReadAt < openedAt.current) return;
    void loadIntegrations();
  }, [healthReadAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // The api sent the merchant back without the acknowledgement: ask again,
  // rather than showing a generic error. The provider comes from the
  // redirect and the version from the FRESH rows the mount effect above is
  // already fetching (one fetch, so the invalidations fire once). A row with
  // no requiresAck clears quietly; a flagged row with no wording says so;
  // a failed load keeps its own error.
  useEffect(() => {
    if (!ackRedirect || !org || ackAsked.current || !initialRows.current) return;
    ackAsked.current = true;
    void (async () => {
      const rows = await initialRows.current;
      const prompt = ackPromptForRedirect(searchParams, rows);
      if (prompt.kind === "ask") {
        setAckPending({ provider: prompt.provider!, version: prompt.version, targetConfirmed: false });
        setAckOpen(true);
      } else if (prompt.kind === "unavailable") {
        setError(ACK_UNAVAILABLE_MESSAGE);
      }
      // Handled: drop the redirect's own params, keep returnTo/returnFor.
      const qs = stripReturnParams(searchParams, ACK_REDIRECT_PARAMS);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    })();
  }, [ackRedirect, org?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Reload the cards AND drop the LinkedIn content caches.
   *
   * ★This page is the only place a Company Page is enabled or disabled, and it
   * holds its state in `useState` + a bare `api.get` — nothing TanStack knows
   * about. So a Page toggle used to leave every LinkedIn hub query serving the
   * previous Page's data, and the Library feed (staleTime 5m, refetchOnMount
   * false, refetchOnWindowFocus false) could not refresh at all short of a hard
   * reload. Wrong-brand content that looks exactly like a quiet week.
   *
   * Invalidating on EVERY reload, not only on the page toggle: connect,
   * reconnect, refresh and disconnect all change what the hub should show, and
   * an invalidate on a fresh cache costs nothing.
   */
  async function loadIntegrations(opts?: { allowCached?: boolean }): Promise<Integration[] | null> {
    invalidateLinkedInContentQueries(queryClient);
    // Messenger and Instagram messages follow the Meta connection and its Pages: re-read them with the list (connect, reconnect,
    // refresh and disconnect all land here).
    void queryClient.invalidateQueries({ queryKey: DM_STATUS_KEY });
    // ★ the WhatsApp connection decides the cart status' whatsappReady and the dry run's blocker: the Carts pages refetch when next opened (review 2026-12-24)
    void queryClient.invalidateQueries({ queryKey: ["wa-marketing"] });
    try {
      const listQuery = integrationsListQuery(org?._id, business?._id);
      // Stale-while-revalidate, never stale-only: a list a nav-link prefetch
      // warmed paints at once, and the read below still goes to the api, so a
      // connect that finished in another tab or an OAuth return is never hidden.
      if (opts?.allowCached === true) {
        const warm = queryClient.getQueryData(listQuery.queryKey);
        if (warm) {
          setIntegrations(flattenMetaIntegration(warm.integrations));
          setMetaPublish(warm.metaPublish);
          setLoading(false);
        }
      }
      const data = await queryClient.fetchQuery({ ...listQuery, staleTime: 0 });
      const fresh = flattenMetaIntegration(data.integrations);
      setIntegrations(fresh);
      setMetaPublish(data.metaPublish);
      setLoadFailed(false);
      return fresh;
    } catch (err) {
      setLoadFailed(true);
      if (err instanceof ApiError) setError(err.message);
      else setError("Failed to load integrations");
      return null;
    } finally {
      setLoading(false);
    }
  }

  /** The api's Meta login facts, as carried on a flattened Meta card. */
  function metaInfoFor(provider: string): MetaLoginInfo {
    const row = integrations.find((i) => i.provider === provider);
    return { metaLogin: row?.metaLogin, metaConnections: row?.metaConnections };
  }

  // The connection key dialog by its own address, for a site where Connect in the plugin cannot work (L-5).
  const wantsKey = searchParams?.get("wordpress") === "key";
  useEffect(() => {
    if (wantsKey) setConnectModal("wordpress");
  }, [wantsKey]);

  async function handleConnect(provider: string, authType: string, ackVersion?: string, targetConfirmed = false) {
    // A new WordPress site is added by address, with no key to copy (L-5). A connection already there keeps its key dialog.
    const site = provider === "wordpress" ? integrations.find((i) => i.provider === "wordpress") : undefined;
    if (provider === "wordpress" && !site?.connected && !isRecoverableStatus(site?.status)) {
      router.push("/dashboard/integrations/wordpress/add");
      return;
    }
    // The api flags a provider that needs an acknowledgement first. Ask,
    // and come back here with the accepted version.
    const ackPrompt = ackPromptFor(integrations, provider);
    if (ackPrompt.kind === "unavailable") {
      // Flagged, but this build has no wording for it: say so, do not navigate.
      setError(ACK_UNAVAILABLE_MESSAGE);
      return;
    }
    if (ackPrompt.kind === "ask" && !ackVersion) {
      // Carry whether the target was already confirmed, so it is not asked twice.
      setAckPending({ provider, version: ackPrompt.version, targetConfirmed });
      setAckOpen(true);
      return;
    }
    const realProvider = resolveProvider(provider);
    // WhatsApp can ONLY be connected via Meta's Embedded Signup (the v4 flow
    // with a config_id + WhatsApp scopes + the WA_EMBEDDED_SIGNUP postMessage
    // that carries waba_id/phone_number_id). The generic facebook /authorize
    // OAuth this card would otherwise hit requests pages/instagram/ads scopes
    // and never populates whatsappAccounts, so it can't connect WhatsApp at
    // all. Intercept the virtual "whatsapp" card BEFORE the oauth2 redirect
    // and launch the same Embedded Signup component the /dashboard/content
    // /whatsapp page uses, hosted in a modal here for consistency.
    if (provider === "whatsapp") {
      setConnectModal("whatsapp");
      return;
    }
    // Shopify App Store requirement 2.3.1: installation must initiate from a
    // Shopify-owned surface (the App Store listing / Shopify admin) — apps
    // must NOT ask merchants to type their myshopify.com domain to start an
    // install. So instead of a domain-entry dialog, send the merchant to our
    // App Store listing; Shopify then drives the OAuth/install flow back to us.
    if (realProvider === "shopify") {
      window.open(
        process.env.NEXT_PUBLIC_SHOPIFY_APP_STORE_URL ?? "https://apps.shopify.com/",
        "_blank",
      );
      return;
    }
    if (authType === "oauth2") {
      // Say which business and organization this connect lands in BEFORE
      // leaving: the api attaches it to whatever the session is pinned to (CX-1).
      if (!targetConfirmed) {
        setTargetPending({ provider, authType, ackVersion });
        return;
      }
      // Compare against BOTH the card's own key and the resolved OAuth
      // provider. The Meta cards are virtual — `facebook_pages`,
      // `instagram`, `meta_ads` and `whatsapp` all resolve to `facebook` —
      // so matching only `realProvider` would drop the returnTo for a CTA
      // that named the exact card the user then clicked, which is the
      // inverse of what this scoping is for.
      const landing =
        !returnFor || returnFor === realProvider || returnFor === provider
          ? returnTo
          : DEFAULT_RETURN_TO;
      // A Meta card names its product (`purpose=content|ads`), so the api
      // opens that product's own Login for Business configuration — except a
      // reconnect of a broken shared row, which must replace that row's
      // token (metaActionPurpose).
      const authorizeUrl = withMetaLoginPurpose(
        `${API_BASE_URL}/v1/integrations/${realProvider}/authorize` +
          `?returnTo=${encodeURIComponent(landing)}`,
        metaActionPurpose(metaInfoFor(provider), provider),
      );
      window.location.href = ackVersion ? withOverseasAck(authorizeUrl, ackVersion) : authorizeUrl;
    } else if (authType === "api_key") {
      setConnectModal(realProvider);
    }
  }

  async function handleApiKeyConnect(provider: string, apiKey: string, config: Record<string, string>) {
    const result = await api.post<{
      provider: string;
      status: string;
      account: { externalId: string; name: string };
    }>(`/v1/integrations/${provider}/connect`, { apiKey, config });
    await loadIntegrations();
    setConnectModal(null);
    return result;
  }

  async function handleRefresh(provider: string) {
    const realProvider = resolveProvider(provider);
    setRefreshing(provider);
    setError("");
    try {
      await api.post<{ account: Integration["account"] }>(
        withMetaLoginPurpose(`/v1/integrations/${realProvider}/refresh`, metaLoginPurposeFor(provider)),
        {}
      );
      // Reload all integrations so virtual Meta cards update correctly
      await loadIntegrations();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Failed to refresh. Please try again.");
    } finally {
      setRefreshing(null);
    }
  }

  async function handleSync(provider: string) {
    const realProvider = resolveProvider(provider);
    setSyncing(provider);
    setError("");
    try {
      await api.post(`/v1/integrations/${realProvider}/sync`, {});
      await loadIntegrations();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Sync failed. Please try again.");
    } finally {
      setSyncing(null);
    }
  }

  async function handleRepairWebhook(provider: string) {
    const realProvider = resolveProvider(provider);
    const providerLabel =
      integrations.find((i) => i.provider === provider)?.name ?? provider;
    setRepairingWebhook(provider);
    setError("");
    try {
      await api.post(`/v1/integrations/${realProvider}/repair-webhook`, {});
      // Refetch so the chip reflects the post-repair state. The cron
      // will recompute webhookHealth on its next tick; in the meantime
      // the connection card still shows the prior band, which is
      // honest ("we re-registered; awaiting verification").
      await loadIntegrations();
    } catch (err) {
      // Translate the api's structured error codes into user-actionable
      // copy. The raw `err.message` from the api ("X returned no webhook
      // config — check provider logs") is ops-speak — a user can't
      // "check provider logs", and "missing something" leaves them
      // staring at a Dismiss button with nothing to do. Codes are
      // stable per the /v1/integrations/:provider/repair-webhook route
      // (fail(c, ..., CODE, ...) returns ApiError.code on the b2c side).
      if (err instanceof ApiError) {
        setError(friendlyRepairWebhookError(err, providerLabel));
      } else {
        setError(`Couldn't re-register the ${providerLabel} webhook. Please try again.`);
      }
    } finally {
      setRepairingWebhook(null);
    }
  }

  async function handleBackfillSync() {
    setBackfilling(true);
    setBackfillResult(null);
    setError("");
    try {
      const result = await api.post<{
        total: number;
        imported: number;
        updated: number;
        importErrors: number;
        tagged: number;
        tagErrors: number;
        remaining: number;
        message: string;
      }>("/v1/content/backfill-sync", {});

      let taggedSoFar = result.tagged;
      let tagRemaining = result.remaining;
      while (tagRemaining > 0) {
        setBackfillResult({
          message: `Imported ${result.imported} newsletters. AI tagging: ${taggedSoFar} done, ${tagRemaining} remaining...`,
          hasErrors: false,
        });
        try {
          const tagResult = await api.post<{
            total: number;
            tagged: number;
            remaining: number;
            done: boolean;
            message: string;
          }>("/v1/content/backfill-tags", {});
          taggedSoFar += tagResult.tagged;
          tagRemaining = tagResult.remaining;
          if (tagResult.done) break;
        } catch {
          break;
        }
      }

      setBackfillResult({
        message: tagRemaining === 0
          ? `${result.imported} newsletters imported, all ${taggedSoFar} tagged with AI insights.`
          : result.message,
        hasErrors: result.importErrors > 0 || result.tagErrors > 0,
      });
      await loadIntegrations();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Backfill sync failed. Please try again.");
    } finally {
      setBackfilling(false);
    }
  }

  async function handleDisconnect(provider: string) {
    // WhatsApp lives in its own int_connections row (keyed by WABA id) and has
    // a dedicated disconnect that removes ONLY that row + unsubscribes only the
    // WABA webhook. The generic facebook disconnect below revokes ALL Meta
    // permissions via Graph (DELETE /me/permissions), which would also drop
    // Facebook Pages, Instagram and Meta Ads — so route the WhatsApp card to
    // its own endpoint and leave the other Meta surfaces connected.
    if (provider === "whatsapp") {
      setDisconnecting(provider);
      try {
        await api.delete("/v1/meta/whatsapp/connection");
        // Refetch rather than optimistically flipping every facebook-backed
        // card — only the WhatsApp surface changed.
        await loadIntegrations();
      } catch (err) {
        if (err instanceof ApiError) setError(err.message);
        else setError("Failed to disconnect WhatsApp. Please try again.");
      } finally {
        setDisconnecting(null);
      }
      return;
    }
    const realProvider = resolveProvider(provider);
    setDisconnecting(provider);
    try {
      await api.delete(withMetaLoginPurpose(`/v1/integrations/${realProvider}`, metaLoginPurposeFor(provider)));
      if (metaLoginPurposeFor(provider)) {
        // ★A Meta card disconnects the row that serves it, and only the cards
        // that row serves go with it — the Meta Ads card leaves a separately
        // connected Pages alone. Flipped at once, then confirmed by the api.
        const going = new Set(metaCardsDisconnectedBy(metaInfoFor(provider), provider));
        setIntegrations((prev) =>
          prev.map((i) =>
            going.has(i.provider)
              ? { ...i, connected: false, status: "disconnected", account: undefined }
              : i
          )
        );
        await loadIntegrations();
      } else {
        setIntegrations((prev) =>
          prev.map((i) =>
            resolveProvider(i.provider) === realProvider
              ? { ...i, connected: false, status: "disconnected", account: undefined }
              : i
          )
        );
      }
      // ★★AND THE HEALTH PANEL ABOVE HAS TO BE TOLD. It caches for half an hour,
      // so without this a merchant who disconnects Google Analytics keeps
      // reading green analytics verdicts directly above the card that now says
      // "not connected" — the panel contradicting the page it is printed on,
      // which is worse than either answer alone. Only for the providers the
      // check actually reads: three live Google calls sit behind a refetch.
      if (affectsMeasurementHealth(realProvider)) {
        queryClient.invalidateQueries({ queryKey: ["measurement-health"] });
      }
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
    } finally {
      setDisconnecting(null);
    }
  }

  // ── Filtering and grouping ───────────────────────────────────
  const filtered = useMemo(() => {
    if (!search.trim()) return integrations;
    const q = search.toLowerCase();
    return integrations.filter((i) => i.name.toLowerCase().includes(q) || i.provider.toLowerCase().includes(q) || (i.description || "").toLowerCase().includes(q));
  }, [integrations, search]);
  const groups = useMemo(() => groupAccounts(filtered), [filtered]);

  /**
   * The cards that belong to one provider, drawn under its Manage (they used to sit loose above and below the grid):
   * X posting price and switch and X messages under X, WordPress images and business under WordPress, and the TikTok pixel and
   * catalog feed under TikTok Ads (a connected TikTok Ads row only).
   */
  function manageExtrasFor(item: Integration): React.ReactNode {
    if (item.provider === "tiktok_ads" && tiktokConnectionPresent(item.status)) {
      // Which TikTok pixel receives orders, and the catalog feed URL (TT-PX). It needs this page's reconnect (acknowledgement and
      // target confirm), which the Tracking screen cannot run, so the card stays here under the row rather than losing its Reconnect.
      // It shows for a broken connection too, paused, as before.
      return (
        <TikTokTrackingCard
          advertisers={tiktokAdvertisers(item.account?.extra)}
          advertisersTruncated={tiktokAdvertisersTruncated(item.account?.extra)}
          connectionStatus={item.status}
          onReconnect={() => void handleConnect("tiktok_ads", item.authType)}
        />
      );
    }
    if (!item.connected) return null;
    if (item.provider === "x") {
      return (
        <>
          {/* Posting to X in Peaks, and the switch for posts with links (MR-X1). */}
          <XPostingCard />
          {/* X messages (Inbox lane I3g): renders nothing until the api says they are released. */}
          <XDmConnect />
        </>
      );
    }
    if (item.provider === "wordpress") {
      return (
        <>
          {/* AI featured images for WordPress: off until turned on here, with a monthly limit in Peaks (CS-5b). */}
          <WordPressImagesCard />
          {/* A WordPress site with no business, in an account with several: the owner or admin picks one. */}
          <WordPressBusinessCard />
        </>
      );
    }
    return null;
  }

  return (
    <PageShell width="standard">
      {/* Confirms an OAuth round trip that came back here (?returnTo=). The
          page's own fetch already shows the new state; this is the "it
          worked" the user is owed. */}
      <OAuthConnectResult />
      <PageHeader
        title="Connected accounts"
        description="The platforms Peakhour posts to, reads from and runs ads on. Broken ones are listed first."
      />

      {/* ★★CAN THE NUMBERS BE BELIEVED — HERE, BECAUSE THIS IS WHERE A MERCHANT
          LANDS AFTER CONNECTING. `returnTo` defaults to this page, so the panel
          is the first thing after "it worked": the moment a property is
          attached is the moment to say whether it is pointed at the right site,
          and every screen in the product renders whether it is or not.

          It renders nothing for a business with nothing connected, and nothing
          when it cannot load. */}
      <MeasurementHealthPanel compact />

      {/* One filter row: search. The groups below replace the old tabs and category chips. */}
      <DataToolbar
        search={
          <DataToolbarSearch
            placeholder="Search platforms…"
            aria-label="Search accounts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        }
      />

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
          <button onClick={() => setError("")} className="ml-auto text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <LoadingState shape="list" label="Loading connected accounts" />
      ) : loadFailed && integrations.length === 0 ? (
        <ErrorState what="your connected accounts" reason="Status unknown." onRetry={() => { setError(""); setLoading(true); void loadIntegrations(); }} />
      ) : filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No account matches &ldquo;{search}&rdquo;. Clear the search to see them all.</p>
      ) : (
        groups.map((group) => {
          // The shared Facebook account note, once per group (not per row).
          const sharedNote = group.rows.map((r) => metaSharedAccountNote(r.provider)).find((n) => n !== null) ?? null;
          return (
            <Card key={group.key} className={group.key === "fix" ? "gap-0 border-warning p-0" : "gap-0 p-0"} data-testid={`account-group-${group.key}`}>
              <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-1">
                {/* h2, not h3: PageHeader emits the page's <h1> (axe `heading-order`). */}
                <h2 className="text-sm font-semibold text-foreground">{group.label}</h2>
                <span className="text-micro text-muted-foreground">{groupCount(group.key, group.rows)}</span>
              </div>
              {sharedNote ? <p className="px-4 pb-1 text-xs text-muted-foreground">{sharedNote}</p> : null}
              {group.key === "web" && group.rows.some((r) => GOOGLE_STATUS_PROVIDERS.has(r.provider)) ? <GoogleStatusNotice /> : null}
              <div className="divide-y">
                {group.rows.map((item) => (
                  <IntegrationRow
                    // Keyed on the business too: an open Manage, a pending Reconnect or a picker's state never carries over a business switch.
                    key={`${businessId ?? "none"}:${item.provider}`}
                    integration={item}
                    metaPublish={metaPublish}
                    onConnect={() => handleConnect(item.provider, item.authType)}
                    onConnectConfirmed={() => handleConnect(item.provider, item.authType, undefined, true)}
                    onDisconnect={() => handleDisconnect(item.provider)}
                    onRefresh={() => handleRefresh(item.provider)}
                    onSync={() => handleSync(item.provider)}
                    onBackfillSync={item.provider === "beehiiv" ? handleBackfillSync : undefined}
                    onRepairWebhook={() => handleRepairWebhook(item.provider)}
                    onChanged={loadIntegrations}
                    backfillResult={item.provider === "beehiiv" ? backfillResult : null}
                    disconnecting={disconnecting === item.provider}
                    refreshing={refreshing === item.provider}
                    syncing={syncing === item.provider}
                    backfilling={item.provider === "beehiiv" ? backfilling : false}
                    repairingWebhook={repairingWebhook === item.provider}
                    manageExtras={manageExtrasFor(item)}
                  />
                ))}
              </div>
            </Card>
          );
        })
      )}

      <ConnectTargetDialog
        open={targetPending !== null}
        providerName={targetPending ? (integrations.find((i) => i.provider === targetPending.provider)?.name ?? formatProviderName(resolveProvider(targetPending.provider))) : ""}
        onCancel={() => setTargetPending(null)}
        onConfirm={() => {
          const pending = targetPending;
          setTargetPending(null);
          if (pending) void handleConnect(pending.provider, pending.authType, pending.ackVersion, true);
        }}
      />

      {/* Beehiiv connect modal */}
      <BeehiivConnectModal
        open={connectModal === "beehiiv"}
        onClose={() => setConnectModal(null)}
        onConnect={(apiKey, publicationId) =>
          handleApiKeyConnect("beehiiv", apiKey, { publicationId })
        }
      />

      {/* AppsFlyer connect modal (GG-4a): an API token, proved against one of the business's own confirmed apps */}
      <AppsFlyerConnectModal
        open={connectModal === "appsflyer"}
        onClose={() => setConnectModal(null)}
        onConnect={(apiKey, appId) => handleApiKeyConnect("appsflyer", apiKey, { appId })}
      />

      {/* The app stores' own install counts (GG-4b): a key the merchant creates, sealed by the api */}
      <AppStoreConnectConnectModal
        open={connectModal === "app_store_connect"}
        onClose={() => setConnectModal(null)}
        onConnect={(apiKey, config) => handleApiKeyConnect("app_store_connect", apiKey, config)}
      />
      <PlayConsoleConnectModal
        open={connectModal === "play_console"}
        onClose={() => setConnectModal(null)}
        onConnect={(apiKey, config) => handleApiKeyConnect("play_console", apiKey, config)}
      />

      {/* WhatsApp — v4 Embedded Signup, the same flow as /dashboard/content/whatsapp */}
      <WhatsAppConnectModal
        open={connectModal === "whatsapp"}
        onClose={() => setConnectModal(null)}
        onConnected={loadIntegrations}
      />

      {/* Overseas acknowledgement — TikTok for a business in India */}
      <OverseasAckDialog
        version={ackPending?.version ?? ""}
        open={ackOpen}
        onCancel={() => setAckOpen(false)}
        onConfirm={(version) => {
          const pending = ackPending;
          setAckOpen(false);
          // The row's own authType: confirm continues down its normal path.
          const row = pending && integrations.find((i) => i.provider === pending.provider);
          if (pending && row) void handleConnect(pending.provider, row.authType, version, pending.targetConfirmed);
        }}
      />

      {/* WordPress / WooCommerce — generate a connection key for the plugin */}
      <WordPressConnectModal
        open={connectModal === "wordpress"}
        onClose={() => {
          setConnectModal(null);
          // Left in the address, it would open the dialog again on a reload.
          if (wantsKey) {
            const qs = stripReturnParams(searchParams, ["wordpress"]);
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
          }
        }}
      />
    </PageShell>
  );
}

// ── WhatsApp Connect Modal ─────────────────────────────────────────
// Hosts the shared v4 Embedded Signup component in a dialog so the
// Integrations page and the Content channels hub drive the identical
// flow (config_id popup → POST /v1/meta/whatsapp/embedded-signup).
