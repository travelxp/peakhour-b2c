"use client";

import { XRowPrice } from "@/components/integrations/x-posting-card";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale } from "@/hooks/use-locale";
import { useRoleAbilities } from "@/hooks/use-role-abilities";
import { roleNote } from "@/lib/role-abilities";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ConfirmDialog } from "@/components/molecules/confirm-dialog";
import { ConnectTargetDialog } from "@/components/integrations/connect-target-dialog";
import { Plug, AlertCircle, CheckCircle, ChevronDown, ExternalLink, Unplug, RefreshCw, Loader2, Download } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { resolveProvider, isMetaVirtual, metaDisconnectCopy, metaAdsCardServed } from "@/lib/integrations-meta";
import { isRecoverableStatus } from "@/lib/integration-card-state";
import type { MetaPublishAnswer } from "@/lib/channel-connection";
import { useBusinessZone } from "@/hooks/use-business-zone";
import { formatCheckedInZone, formatSyncedInZone, needsPageChoice, rowAction, rowDetail, rowName, rowStatus } from "@/lib/integrations-row";
import { Integration, PROVIDER_ICONS, PROVIDER_TILES } from "./shared";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { channelEntry } from "@/lib/channel-catalogue";
import { LinkedInAdsStatus, LinkedInContentPages } from "./linkedin-panels";
import { LinkedInPageAdAccount } from "./linkedin-page-ad-account";
import { MetaAccountsPanel } from "./meta-accounts-panel";
import { AdAccountChoice } from "@/components/ads/ad-account-choice";
import { XAdAccountChoice } from "@/components/ads/x-ad-account-choice";

const FREE = <span className="font-normal opacity-75"> · free</span>;

/**
 * One account as one slim row (Console design `#acct-accounts`): official logo, name, one detail line, a status word and one main action.
 * Everything the old box held lives under Manage, in place under the row: page and ad account pickers, messaging switches, sync, webhook
 * repair, refresh, the other connected accounts, errors, and Disconnect with its confirm. A row that needs a choice before it works
 * opens by default. `manageExtras` carries the cards that belong to this provider (X posting, WordPress images, TikTok tracking).
 */
export function IntegrationRow({
  integration,
  onConnect,
  onConnectConfirmed,
  onDisconnect,
  onRefresh,
  onSync,
  onBackfillSync,
  onRepairWebhook,
  onChanged,
  backfillResult,
  disconnecting,
  refreshing,
  syncing,
  backfilling,
  repairingWebhook,
  manageExtras,
  metaPublish,
}: {
  integration: Integration;
  onConnect: () => void;
  /** Reconnect confirmed in the row's own dialog, which already names the target (CX-1): the page skips its connect confirm. */
  onConnectConfirmed?: () => void;
  onDisconnect: () => void;
  onRefresh: () => void;
  onSync: () => void;
  onBackfillSync?: () => Promise<void>;
  /** The "Re-register" action on a red webhook chip: the page calls POST /v1/integrations/:provider/repair-webhook and then refetches. */
  onRepairWebhook?: () => Promise<void>;
  /** Called after a picker persists a change, so the page refetches /v1/integrations. */
  onChanged?: () => void;
  backfillResult?: { message: string; hasErrors: boolean } | null;
  disconnecting: boolean;
  refreshing: boolean;
  syncing: boolean;
  backfilling: boolean;
  repairingWebhook: boolean;
  /** Cards that belong under this row's Manage (connected rows only). */
  manageExtras?: React.ReactNode;
  /** The api's answer to "can a post be sent" for Facebook and Instagram, served beside the list: the pill says why a working login still cannot post. */
  metaPublish?: MetaPublishAnswer;
}) {
  const { formatDateTime } = useLocale();
  const businessZone = useBusinessZone();
  // FX-ROLES (S2-03): the api asks an owner or admin to disconnect; the button says so instead of failing after the press.
  const disconnectRoleNote = roleNote(useRoleAbilities(), "manage", "disconnect an app");
  const queryClient = useQueryClient();
  const [reconnectOpen, setReconnectOpen] = useState(false);
  const name = rowName(integration);
  // A row that cannot work until the merchant chooses opens by default, and opens when the choice turns up after the list reloads.
  const choiceNeeded = needsPageChoice(integration);
  // The deep link from the post-connect "choose your Company Page" prompt (?manage_pages=1) opens the LinkedIn row's Manage, where the
  // Pages dialog opens itself from the same param. Read once, on mount: closing the dialog or Manage never reopens it.
  const searchParams = useSearchParams();
  const linkedInPages = integration.provider === "linkedin_content" && Array.isArray(integration.account?.extra?.pages) ? integration.account!.extra!.pages.length : 0;
  const deepLinked = integration.connected && linkedInPages > 0 && searchParams?.get("manage_pages") === "1";
  const [manageOpen, setManageOpen] = useState(choiceNeeded || deepLinked);
  const [sawChoice, setSawChoice] = useState(choiceNeeded);
  if (sawChoice !== choiceNeeded) {
    setSawChoice(choiceNeeded);
    if (choiceNeeded) setManageOpen(true);
  }

  // The official logo beside every app name (E5): the channel catalogue's first, then the brand icon table. Only a provider with
  // neither falls back to the plug glyph. Meta Ads reads as Facebook, never a generic megaphone.
  const catalogueLogo = channelEntry(integration.provider);
  const useCatalogueLogo = !!catalogueLogo && (!PROVIDER_ICONS[integration.provider] || integration.provider === "meta_ads");
  const Icon = PROVIDER_ICONS[integration.provider] || Plug;
  const tile = useCatalogueLogo ? undefined : PROVIDER_TILES[integration.provider];
  // A connection that already holds a token the provider no longer accepts. Reconnecting it starts a fresh OAuth, which makes the
  // provider issue a NEW token and invalidate the current one, so it sits behind a confirm (the LinkedIn reconnect loop).
  const isRecoverable = isRecoverableStatus(integration.status);
  const status = rowStatus(integration, metaPublish);
  const action = rowAction(integration, metaPublish);
  const detail = rowDetail(integration, (iso) => (businessZone ? formatSyncedInZone(iso, businessZone) : ""), (iso) => (businessZone ? formatCheckedInZone(iso, businessZone) : ""));
  const isShopify = resolveProvider(integration.provider) === "shopify";
  // Manage holds what a working connection has; a broken row also gets it when it carries cards of its own (TikTok's pixel and feed, paused).
  const hasManage = integration.connected || (isRecoverable && !!manageExtras);
  // These panels act on mount (LinkedIn Page names poll until they land, the Pages dialog opens from the URL, X ad accounts are looked up
  // once), so they stay mounted while Manage is closed. Radix does not hide forced content, so the
  // `data-[state=closed]:hidden` class below does. Everything else mounts when Manage opens.
  const keepMounted = integration.provider === "linkedin_content" || integration.provider === "x_ads";
  const showWebhook = integration.connected && integration.webhookHealth && integration.webhookHealth.band !== "green";

  return (
    <Collapsible open={hasManage ? manageOpen : false} onOpenChange={setManageOpen} data-testid={`account-row-${integration.provider}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${useCatalogueLogo ? "border bg-card" : tile ? "" : "bg-muted text-muted-foreground"}`}
          style={tile}
        >
          {useCatalogueLogo ? <ChannelLogo channel={integration.provider} size={18} /> : <Icon className="h-4 w-4" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1 basis-48">
          <p className="truncate text-sm font-semibold leading-snug">{name}</p>
          <p className={`text-xs leading-snug ${isRecoverable && integration.lastError ? "text-destructive" : "text-muted-foreground"} line-clamp-2`}>{detail}</p>
          {integration.provider === "x" && integration.connected && !isRecoverable ? <XRowPrice /> : null}
          {!integration.connected && !isRecoverable && integration.grantNote ? (
            // What THIS row's connect asks Meta for: only beside a button that connects.
            <p className="mt-0.5 text-micro text-muted-foreground">{integration.grantNote}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status ? <StatusPill tone={status.tone}>{status.label}</StatusPill> : null}
          {showWebhook ? (
            <WebhookHealthChip health={integration.webhookHealth!} onRepair={onRepairWebhook} repairing={repairingWebhook} formatDateTime={formatDateTime} />
          ) : null}
          {action.kind === "reconnect" ? (
            isShopify ? (
              <ConfirmDialog
                trigger={
                  <Button size="sm" aria-label={`Reconnect ${name}`}>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    Reconnect{FREE}
                  </Button>
                }
                title={`Reconnect ${name}?`}
                // Shopify does not reconnect in place: `handleConnect` opens our App Store listing, because App Store req 2.3.1 forbids
                // starting an install from our own surface. The generic copy describes an in-place sign-in and does not apply.
                description="This opens the Shopify App Store. Finish the reinstall from your Shopify admin and your store reconnects with a fresh access token."
                confirmLabel="Reconnect"
                onConfirm={onConnect}
              />
            ) : (
              <>
                <Button size="sm" aria-label={`Reconnect ${name}`} onClick={() => setReconnectOpen(true)}>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  Reconnect{FREE}
                </Button>
                <ConnectTargetDialog
                  open={reconnectOpen}
                  providerName={integration.name}
                  verb="Reconnect"
                  onCancel={() => setReconnectOpen(false)}
                  onConfirm={() => {
                    setReconnectOpen(false);
                    (onConnectConfirmed ?? onConnect)();
                  }}
                  extra="This starts a fresh sign-in and replaces the current access token — the provider invalidates the previous one. Only reconnect if posting is actually failing; repeated reconnects are what break the connection."
                />
              </>
            )
          ) : null}
          {action.kind === "connect" ? (
            <Button size="sm" aria-label={`Connect ${name}`} onClick={onConnect}>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              Connect{FREE}
            </Button>
          ) : null}
          {action.kind === "link" ? (
            <Button asChild size="sm" variant="ghost">
              <Link href={action.href} aria-label={`${action.label}: ${name}`}>{action.label}</Link>
            </Button>
          ) : null}
          {hasManage ? (
            <CollapsibleTrigger asChild>
              <Button size="sm" variant="ghost" aria-label={`Manage ${name}`}>
                Manage
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${manageOpen ? "rotate-180" : ""}`} aria-hidden />
              </Button>
            </CollapsibleTrigger>
          ) : null}
        </div>
      </div>

      {hasManage ? (
        <CollapsibleContent forceMount={keepMounted ? true : undefined} className="space-y-3 border-t bg-muted/20 px-4 py-3 data-[state=closed]:hidden">
          {/* Choosing comes first: nothing below works until it is done. */}
          {integration.provider === "facebook_pages" && integration.account?.extra ? (
            <MetaAccountsPanel
              extra={integration.account.extra}
              onRefresh={onRefresh}
              refreshing={refreshing}
              onChanged={onChanged}
              showAdAccounts={!metaAdsCardServed(integration)}
            />
          ) : null}

          {/* LinkedIn Ads: a compact status badge + detail dialog, and the ad accounts Peakhour may use with the default. A Page's own default is picked just below. */}
          {integration.provider === "linkedin_ads" && integration.account?.extra ? (
            <>
              <LinkedInAdsStatus extra={integration.account.extra} onRefresh={onRefresh} refreshing={refreshing} />
              <div className="space-y-2 rounded-md border border-border/40 p-2">
                <AdAccountChoice
                  provider="linkedin_ads"
                  extra={integration.account.extra}
                  // The Page's choice below lists the enabled accounts: reload it when they change.
                  onChanged={() => { void queryClient.invalidateQueries({ queryKey: ["linkedin-page-ad-account"] }); return onChanged?.(); }}
                />
                <LinkedInPageAdAccount />
                {integration.account.extra.adAccountsTruncated ? (
                  <p className="text-micro text-muted-foreground">Showing the first 1,000 ad accounts this login can reach.</p>
                ) : null}
              </div>
            </>
          ) : null}

          {/* LinkedIn Content: Page list + refresh + Manage Pages dialog, so choosing which admin Pages Peakhour posts to needs no reconnect. */}
          {integration.provider === "linkedin_content" && integration.account?.extra ? (
            <LinkedInContentPages extra={integration.account.extra} onRefresh={onRefresh} refreshing={refreshing} onChanged={onChanged} />
          ) : null}

          {/* Ad accounts Peakhour may use, with the default: one checklist per ads provider. */}
          {integration.provider === "meta_ads" && integration.account?.extra ? (
            <div className="space-y-2 rounded-md border border-border/40 p-2">
              <AdAccountChoice provider="facebook" extra={integration.account.extra} onChanged={onChanged} />
            </div>
          ) : null}
          {integration.provider === "x_ads" && integration.account?.extra ? (
            <div className="space-y-2 rounded-md border border-border/40 p-2">
              <XAdAccountChoice extra={integration.account.extra} onChanged={onChanged} />
            </div>
          ) : null}
          {integration.provider === "google_ads" && integration.account?.extra ? (
            <div className="space-y-2 rounded-md border border-border/40 p-2">
              <AdAccountChoice provider="google_ads" extra={integration.account.extra} onChanged={onChanged} />
            </div>
          ) : null}

          {integration.provider === "beehiiv" ? (
            <BeehiivSyncControls
              integration={integration}
              onSync={onSync}
              onBackfillSync={onBackfillSync}
              backfillResult={backfillResult}
              syncing={syncing}
              backfilling={backfilling}
              formatDateTime={formatDateTime}
            />
          ) : null}

          {/* Every account, not only the primary: a business may hold several stores on one channel. */}
          {(integration.accounts?.length ?? 0) > 1 ? (
            <ul className="space-y-1 rounded-md border px-2.5 py-2" aria-label={`${name} accounts`}>
              <li className="text-micro uppercase tracking-wide text-muted-foreground">{integration.accounts!.length} connected</li>
              {integration.accounts!
                .filter((a) => !a.primary)
                .map((a) => (
                  <li key={a.connectionId} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate">{a.name || a.externalId || "Account"}</span>
                    {a.status !== "active" && (
                      <span className="shrink-0 text-micro text-warning-on-tint">{a.status === "needs_reauth" ? "Needs reconnect" : a.status}</span>
                    )}
                  </li>
                ))}
            </ul>
          ) : null}

          {/* The same explanation the chip's tooltip gives, as plain text: a tooltip does not open on touch. */}
          {integration.webhookHealth && integration.webhookHealth.band !== "green" ? (
            <p className="text-xs text-muted-foreground" data-testid="webhook-explanation">
              {webhookExplanation(integration.webhookHealth)}
              {integration.webhookHealth.lastWebhookAt ? ` Last webhook: ${formatDateTime(integration.webhookHealth.lastWebhookAt)}.` : ""}
            </p>
          ) : null}

          {manageExtras}

          {integration.lastError ? <p className="text-xs text-destructive">{integration.lastError}</p> : null}

          {/* Disconnect */}
          {integration.connected && disconnectRoleNote ? <p className="text-micro text-muted-foreground">{disconnectRoleNote}</p> : null}
          {integration.connected ? <ConfirmDialog
            trigger={
              <Button
                size="sm"
                variant="ghost"
                className="gap-1.5 text-micro text-muted-foreground hover:text-destructive hover:bg-destructive/10 h-7"
                disabled={disconnecting || disconnectRoleNote !== null}
                title={disconnectRoleNote ?? undefined}
                aria-label={`Disconnect ${name}`}
              >
                <Unplug className="h-3 w-3" aria-hidden />
                {disconnecting ? "Disconnecting..." : "Disconnect"}
              </Button>
            }
            title={
              integration.provider === "whatsapp"
                ? "Disconnect WhatsApp"
                : isMetaVirtual(integration.provider)
                  ? `Disconnect ${name}`
                  : "Disconnect integration"
            }
            description={
              integration.provider === "whatsapp"
                ? "This disconnects only WhatsApp Business. Your Facebook Pages, Instagram and Meta Ads stay connected."
                : isMetaVirtual(integration.provider)
                  ? metaDisconnectCopy(
                      { metaLogin: integration.metaLogin, metaConnections: integration.metaConnections },
                      integration.provider,
                      integration.metaConnectedCards,
                    )
                  : `Are you sure you want to disconnect ${integration.name}? You'll need to reconnect to sync data again.`
            }
            confirmLabel="Disconnect"
            variant="destructive"
            onConfirm={onDisconnect}
          /> : null}
        </CollapsibleContent>
      ) : null}
    </Collapsible>
  );
}

// ── Webhook Health Chip ─────────────────────────────────────────────
//
// Compact badge next to the "Live" indicator on connected integration
// cards. Reads `integration.webhookHealth` (cron-written; beehiiv-only
// today). Green is rendered as silence (no chip) so the card stays
// clean when everything's healthy; only grey / yellow / red show.
//
// Hover surfaces the reason in plain English. Red carries a
// "Re-register" action that hits POST /:provider/repair-webhook.
//
// All bands are user-readable explanations — no internal acronyms.

function webhookExplanation(health: NonNullable<Integration["webhookHealth"]>): string {
  const missing = Math.max(0, health.postsLast30dViaCron - health.postsLast30dViaWebhook);
  if (health.band === "red") {
    switch (health.redReason) {
      case "not_registered_on_provider":
        return "The webhook is no longer registered on the provider's side — likely revoked in the provider's UI. Click Re-register to fix.";
      case "signature_invalid":
        return "Recent webhooks failed signature verification — usually means the signing secret is out of sync. Click Re-register to rotate.";
      case "reconciliation_gap":
        return `${missing} of your last ${health.postsLast30dViaCron} posts didn't arrive via webhook. The hourly sync rescued them, but real-time delivery is broken.`;
      default:
        return "Webhook delivery looks broken.";
    }
  }
  if (health.band === "yellow") {
    if (missing > 0) {
      return `${missing} of your last ${health.postsLast30dViaCron} posts missed the webhook. The hourly sync picked them up — investigate if this keeps happening.`;
    }
    return "An isolated webhook signature failure was recorded recently. Worth keeping an eye on but no action needed yet.";
  }
  // grey
  return "Not enough recent posts to verify the webhook end-to-end yet. The chip will turn green once you publish a post and the hourly sync confirms it arrived in real time.";
}

function WebhookHealthChip({
  health,
  onRepair,
  repairing,
  formatDateTime,
}: {
  health: NonNullable<Integration["webhookHealth"]>;
  onRepair?: () => Promise<void>;
  repairing: boolean;
  formatDateTime: (d: string) => string;
}) {
  // Healthy band: silent. Adding a green chip on every healthy card
  // is visual noise — the existing "Live" badge already signals
  // healthy. We surface ONLY when there's something to communicate.
  if (health.band === "green") return null;


  // Per-band copy + style.
  const label =
    health.band === "red"
      ? "Webhook issue"
      : health.band === "yellow"
        ? "Webhook lagging"
        : "Webhook not verified yet";

  const className =
    health.band === "red"
      ? "bg-destructive/15 text-destructive-on-tint border-destructive/30"
      : health.band === "yellow"
        ? "bg-warning/15 text-warning-on-tint border-warning/40"
        : "bg-muted text-muted-foreground border-border";

  const longExplanation = webhookExplanation(health);

  // Red bands also render an inline "Re-register" button next to the
  // chip so the action is reachable on touch devices (Tooltip doesn't
  // open on tap) and by keyboard. Tooltip continues to show the long
  // explanation on hover/focus for desktop users.
  const showInlineRepair = health.band === "red" && Boolean(onRepair);

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge
            variant="outline"
            tabIndex={0}
            className={`gap-0.5 text-micro px-1.5 py-0 shrink-0 cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className}`}
          >
            {label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-[280px] text-micro space-y-1.5">
          <p>{longExplanation}</p>
          {health.lastWebhookAt && (
            <p className="text-muted-foreground">
              Last webhook: {formatDateTime(health.lastWebhookAt)}
            </p>
          )}
        </TooltipContent>
      </Tooltip>
      {showInlineRepair && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-5 text-micro px-1.5 shrink-0"
          onClick={() => {
            void onRepair!();
          }}
          disabled={repairing}
        >
          {repairing ? "Re-registering…" : "Re-register"}
        </Button>
      )}
    </TooltipProvider>
  );
}

// ── Beehiiv Sync Controls ───────────────────────────────────────────

function BeehiivSyncControls({
  integration,
  onSync,
  onBackfillSync,
  backfillResult,
  syncing,
  backfilling,
  formatDateTime,
}: {
  integration: Integration;
  onSync: () => void;
  onBackfillSync?: () => Promise<void>;
  backfillResult?: { message: string; hasErrors: boolean } | null;
  syncing: boolean;
  backfilling: boolean;
  formatDateTime: (d: string) => string;
}) {
  return (
    <div className="space-y-2">
      {integration.lastSyncAt && (
        <p className="text-micro text-muted-foreground">
          Last synced {formatDateTime(integration.lastSyncAt)}
        </p>
      )}

      {backfillResult && (
        <div className={`rounded-md border px-2.5 py-1.5 text-micro flex items-center gap-1.5 ${
          backfillResult.hasErrors
            ? "border-warning/40 bg-warning/10 text-warning-on-tint"
            : "border-success/30 bg-success/10 text-success-on-tint"
        }`}>
          {backfillResult.hasErrors ? (
            <AlertCircle className="h-3 w-3 shrink-0" />
          ) : (
            <CheckCircle className="h-3 w-3 shrink-0" />
          )}
          <span className="truncate">{backfillResult.message}</span>
        </div>
      )}

      <div className="flex gap-1.5">
        <Button
          size="sm"
          variant="outline"
          className="flex-1 gap-1 text-micro h-7"
          onClick={onSync}
          disabled={syncing || backfilling}
        >
          <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Syncing..." : "Sync"}
        </Button>
        {onBackfillSync && (
          <Button
            size="sm"
            variant="outline"
            className="flex-1 gap-1 text-micro h-7"
            onClick={onBackfillSync}
            disabled={syncing || backfilling}
          >
            {backfilling ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            {backfilling ? "Importing..." : "Import all"}
          </Button>
        )}
      </div>
      {backfilling && (
        <p className="text-micro text-muted-foreground">
          This may take a minute. Please don&apos;t close this page.
        </p>
      )}
    </div>
  );
}
