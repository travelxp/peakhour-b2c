"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { ApiError } from "@/lib/api";
import { linkedInAdsApi, type ManagedCampaign } from "@/lib/api/linkedin-ads";
import { formatDeclaredAt } from "@/lib/ads-copy";
import { flightEndBanner, flightEndDetail } from "@/lib/flight-end-copy";
import { audienceClaim, reachLine } from "@/lib/audience-card-rules";
import { attributeLabel } from "@/lib/audience-library-rules";
import { campaignAccountState } from "@/lib/linkedin-ad-accounts";
import { reconnectHref, ADS_LINKEDIN_PATH, LINKEDIN_ADS_PROVIDER } from "@/lib/integrations-connect";
import { toastAdAccountForbidden, toastAdAccountNotAuthorized, toastUnhandledApiError } from "@/lib/toast-errors";
import { ConfirmAction } from "@/components/console/confirm-action";
import { StatusPill } from "@/components/console/status-pill";
import { Tile, TileGrid } from "@/components/console/tile";
import { SaveAudienceDialog } from "@/components/audience/save-audience-dialog";
import { UseSavedAudienceDialog } from "@/components/audience/use-saved-audience-dialog";
import { Button as SdkButton } from "@ui-sdk/react/button";
import { SMALL_BTN_CLS } from "./setting-editors/parts";
import { TargetingDialog, editorTargeting } from "./linkedin-targeting-dialog";
import { useOptionalAuth } from "@/providers/auth-provider";
import { fmtNum } from "@/lib/number-format";

import { formatInBusinessZone } from "@/lib/zoned-format";
/**
 * LinkedIn parts of the campaign page and the Campaigns page, carried over from the old "Manage a channel" LinkedIn panel: refresh the figures now, the two alarms
 * (running past its budget cap; running past its end date), the lead figures, the account note, and the audience read-out with its one-click "Looks right".
 * All of it reads the business's managed campaigns (one cache key, one request) and every write is scoped by the api to the session's organisation and business.
 */

export const LINKEDIN_MANAGED_KEY = ["linkedin-managed-campaigns"] as const;
const RECONNECT_HREF = reconnectHref(ADS_LINKEDIN_PATH, LINKEDIN_ADS_PROVIDER);

/** The business's managed LinkedIn campaigns. A failed read is not an error of the page: the parts that need it show nothing. */
export function useLinkedInManaged() {
  // Scoped to the business as well as the user's session, so switching business never shows the last one's campaigns. Invalidating LINKEDIN_MANAGED_KEY reaches every business's entry.
  const businessId = useOptionalAuth()?.business?._id;
  return useQuery({ queryKey: [...LINKEDIN_MANAGED_KEY, businessId ?? null], queryFn: () => linkedInAdsApi.managedCampaigns(), staleTime: 30_000, refetchOnWindowFocus: false, retry: false });
}

export function moneyText(value: number | undefined, currency?: string): string {
  if (typeof value !== "number") return "—";
  if (currency) {
    try { return fmtNum(value, { style: "currency", currency, maximumFractionDigits: 2 }); } catch { /* unknown ISO code: plain number below */ }
  }
  const rounded = Math.round(value * 100) / 100;
  return currency ? `${currency} ${rounded}` : String(rounded);
}

export const linkedinCampaignHref = (id: string) => `/dashboard/growth/campaigns/${encodeURIComponent(id)}?channel=linkedin`;

/** What a failed refresh says. A reconnect is the one thing the merchant can fix here, so it is the one with a link. */
function syncRefusal(err: unknown): { text: string; reconnect?: boolean } | null {
  const code = err instanceof ApiError ? err.code : undefined;
  if (code === "NEEDS_REAUTH" || code === "NOT_CONNECTED") return { text: "LinkedIn needs a reconnect before the figures can be refreshed.", reconnect: true };
  if (code === "RATE_LIMITED") return { text: "LinkedIn is rate-limiting us. Give it a minute and try again." };
  return null;
}

/**
 * The one LinkedIn "refresh the figures" mutation, with its error handling (reconnect, rate limit, ad account refusals). The header button and the campaign page's "spend not read yet"
 * Refresh both use it (2026-12-23 review round 16: the page's own copy had none of these answers). A sync that came back with no spend (never read) does not claim it was read.
 */
export function useLinkedInSync(id: string, onDone?: () => void) {
  const qc = useQueryClient();
  const sync = useMutation({
    mutationFn: () => linkedInAdsApi.syncCampaign(id),
    onSuccess: (res) => {
      // ★A sync that came back with no `lastUpdated` means Peakhour's store of the figures FAILED (2026-12-23 review round 17), never "no spend yet": it says so, with a Retry. The success words need the stamp.
      if (res?.performance?.lastUpdated) toast.success("Figures refreshed from LinkedIn.");
      else toast.error("LinkedIn's figures couldn't be saved.", { action: { label: "Retry", onClick: () => sync.mutate() } });
      void qc.invalidateQueries({ queryKey: LINKEDIN_MANAGED_KEY });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-performance"] });
      void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] });
      onDone?.();
    },
    onError: (err) => {
      const r = syncRefusal(err);
      const code = err instanceof ApiError ? err.code : undefined;
      if (r) toast.error(r.text, r.reconnect ? { action: { label: "Reconnect", onClick: () => { window.location.href = RECONNECT_HREF; } } } : undefined);
      else if (code === "AD_ACCOUNT_NOT_AUTHORIZED") toastAdAccountNotAuthorized(err, "Refreshing figures");
      else if (code === "AD_ACCOUNT_FORBIDDEN") toastAdAccountForbidden(err, "LinkedIn refused this ad account.");
      else toastUnhandledApiError(err, "refresh the figures", "LinkedIn");
    },
  });
  return sync;
}

/** "Refresh figures now": pulls the campaign's live figures from LinkedIn into Peakhour. Spends nothing, so no confirm; open to every role the api lets read. */
export function LinkedInSyncButton({ id }: { id: string }) {
  const sync = useLinkedInSync(id);
  return (
    <SdkButton className={SMALL_BTN_CLS} disabled={sync.isPending} onClick={() => sync.mutate()}>
      <RefreshCw className={`mr-1.5 size-3.5 ${sync.isPending ? "animate-spin" : ""}`} aria-hidden />
      {sync.isPending ? "Refreshing" : "Refresh figures now"}
    </SdkButton>
  );
}

const NEEDS_OWNER = "Starting or archiving a campaign needs the owner or an admin.";

/** What a failed status change says, one place for pause, start and archive (the old panel's cases). `onChanged` refreshes the row. */
function statusFailure(err: unknown, verb: string, onChanged: () => void) {
  const code = err instanceof ApiError ? err.code : undefined;
  if (code === "NEEDS_REAUTH" || code === "NOT_CONNECTED") toast.error("LinkedIn needs a reconnect before changing campaigns.", { action: { label: "Reconnect", onClick: () => { window.location.href = RECONNECT_HREF; } } });
  else if (code === "AD_ACCOUNT_NOT_AUTHORIZED") toastAdAccountNotAuthorized(err, "Changing campaigns");
  else if (code === "AD_ACCOUNT_FORBIDDEN") toastAdAccountForbidden(err, "LinkedIn refused this ad account.");
  else if (code === "INVALID_TRANSITION") { toast.error("That status change is not possible from the campaign's current state."); onChanged(); }
  else if (code === "NO_PLATFORM_ID" || code === "VALIDATION_GROUP_ID_REQUIRED") toast.error("This campaign is missing its LinkedIn identity and cannot be changed from here. Contact support.");
  else if (code === "RATE_LIMITED") toast.error("LinkedIn is rate-limiting us. Give it a minute and try again.");
  // The change DID apply on LinkedIn and only Peakhour's record failed: the api's own sentence says so, and for a start it means spend began.
  else if (code === "STATUS_PERSIST_FAILED") { onChanged(); toast.warning((err as ApiError).message, { duration: Infinity }); }
  else toastUnhandledApiError(err, verb, "LinkedIn");
}

/**
 * The LinkedIn campaign's header buttons, replacing the shared Pause / Resume pair (the old panel's safeguards, kept):
 * Refresh figures; Pause (a running campaign; also a draft or review one in an ad account the business does not use, where it is the one thing left to do);
 * Start (draft, review or paused only, behind a confirm that shows the budget and warns when no audience is set; off, with its reason, when the account is
 * not used or cannot be confirmed, the campaign has no LinkedIn campaign group, or the person is not an owner or admin); Archive (owner or admin, behind a confirm).
 * Nothing is offered for an archived campaign.
 */
export function LinkedInStatusActions({ id, name, canSpend }: { id: string; name: string; canSpend: boolean | undefined }) {
  const qc = useQueryClient();
  const { row, account, locked } = useLinkedInRow(id);
  const [asking, setAsking] = React.useState<"start" | "pause" | "archive" | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: LINKEDIN_MANAGED_KEY }); void qc.invalidateQueries({ queryKey: ["growth-campaign-detail"] }); void qc.invalidateQueries({ queryKey: ["growth-campaign-changes"] }); };
  const change = useMutation({
    mutationFn: (next: "active" | "paused" | "archived") => linkedInAdsApi.setStatus(id, next),
    onSuccess: (_d, next) => {
      toast.success(next === "active" ? "Campaign started. LinkedIn will start delivery once its review passes." : next === "paused" ? "Campaign paused." : "Campaign archived.");
      setAsking(null);
      refresh();
    },
    onError: (err, next) => { setAsking(null); statusFailure(err, next === "archived" ? "archive the campaign" : "update the campaign", refresh); },
  });
  if (!row?.platformCampaignId || row.status === "archived") return null;
  const budget = row.budget;
  const hasAudience = (editorTargeting(row.targeting)?.facets?.locations?.length ?? 0) > 0;
  const running = row.status === "active";
  const canPause = running || (account?.notUsed === true && ["draft", "review"].includes(row.status));
  const startable = ["draft", "review", "paused"].includes(row.status);
  const startReason = canSpend === false ? NEEDS_OWNER
    : locked ? (account?.notUsed ? "This campaign is in an ad account this business does not use, so it cannot be started." : "Peakhour cannot confirm which ad account this campaign is in, so it cannot be started.")
    : !row.platformCampaignGroupId ? "This campaign has no LinkedIn campaign group, so it cannot be started from here."
    : undefined;
  const money = (n: number | undefined) => moneyText(n, row.currency);
  return (
    <>
      <LinkedInSyncButton id={id} />
      {canPause && <SdkButton className={SMALL_BTN_CLS} disabled={change.isPending} onClick={() => setAsking("pause")}>Pause</SdkButton>}
      {startable && !running && <SdkButton className={SMALL_BTN_CLS} disabled={change.isPending || !canSpend || startReason !== undefined} onClick={() => setAsking("start")}>{row.status === "paused" ? "Resume" : "Start"}</SdkButton>}
      <SdkButton className={SMALL_BTN_CLS} disabled={change.isPending || !canSpend} onClick={() => setAsking("archive")}>Archive</SdkButton>
      {canSpend === false || (startReason && startable && !running) ? <span className="w-full text-micro text-muted-foreground" data-slot="linkedin-action-reason">{canSpend === false ? NEEDS_OWNER : startReason}</span> : null}
      <ConfirmAction
        open={asking === "pause"}
        onOpenChange={(o) => !o && setAsking(null)}
        title="Pause this campaign?"
        what="Its ads stop showing and stop spending. Nothing is deleted."
        where="LinkedIn, in Campaign Manager"
        stops="Until you resume it"
        cost="Pausing costs nothing"
        confirmLabel="Pause campaign"
        cancelLabel="Not now"
        pending={change.isPending}
        onConfirm={() => change.mutate("paused")}
      />
      <ConfirmAction
        open={asking === "start"}
        onOpenChange={(o) => !o && setAsking(null)}
        title="Start spending on this campaign?"
        what={`"${name}" and its LinkedIn campaign group are started and submitted for delivery at ${money(budget?.daily)} a day${typeof budget?.total === "number" ? `, up to ${money(budget.total)} in all (Peakhour pauses it at that total)` : ""}. ${hasAudience ? "Its audience is set. LinkedIn reviews it, then delivers." : "No audience is set yet. Set one first, or LinkedIn will refuse delivery."}`}
        where="LinkedIn, in Campaign Manager"
        stops={budget?.total !== undefined ? `At ${money(budget.total)} spent, or its end date` : "Until you pause it"}
        cost={`Real ad spend, ${money(budget?.daily)} a day`}
        confirmLabel="Start and spend"
        cancelLabel="Not yet"
        pending={change.isPending}
        onConfirm={() => change.mutate("active")}
      />
      <ConfirmAction
        open={asking === "archive"}
        onOpenChange={(o) => !o && setAsking(null)}
        title="Archive this campaign?"
        what={`"${name}" stops${running ? " (it is running now)" : ""} and cannot be restarted from Peakhour. It stays in LinkedIn Campaign Manager, where someone with access can unarchive it.`}
        where="LinkedIn, in Campaign Manager"
        stops="Peakhour cannot restart it"
        cost="Archiving costs nothing"
        confirmLabel="Archive campaign"
        cancelLabel="Keep it"
        destructive
        pending={change.isPending}
        onConfirm={() => change.mutate("archived")}
      />
    </>
  );
}

function AlarmBox({ role, label, children }: { role: "alert" | "status"; label?: string; children: React.ReactNode }) {
  return (
    <div role={role} aria-label={label} className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm" data-slot="linkedin-alarm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive-on-tint" aria-hidden />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  );
}

/**
 * The two alarms for the given campaigns, as the Console's notice: running past the budget cap its owner set, and past its end date and still running. Two boxes, on purpose:
 * "over the cap" and "should have stopped" are different asks (the second is mostly campaigns that UNDER-spend). A campaign in both appears in both.
 * `link` names each campaign with a link to its page (the Campaigns page); the campaign's own page passes false. The wording of the end-date box is `flightEndBanner`'s, which
 * never claims more than the api knows.
 */
export function LinkedInAlarms({ rows, link }: { rows: ManagedCampaign[]; link: boolean }) {
  const overCap = rows.filter((r) => r.spendAlarm?.overCap);
  const flight = flightEndBanner(rows, true);
  const nameOf = (r: Pick<ManagedCampaign, "_id" | "name">) => (link ? <Link className="font-medium text-foreground underline underline-offset-2" href={linkedinCampaignHref(r._id)}>{r.name}</Link> : <span className="font-medium text-foreground">{r.name}</span>);
  const here = rows.length === 1 && !link;
  return (
    <>
      {overCap.length > 0 && (
        <AlarmBox role="alert">
          <p className="font-semibold text-destructive-on-tint">{overCap.length === 1 ? (here ? "This campaign is still running past its budget cap" : "A LinkedIn campaign is still running past its budget cap") : `${overCap.length} LinkedIn campaigns are still running past their budget cap`}</p>
          <p className="text-muted-foreground">LinkedIn may still be spending. <strong className="font-medium text-foreground">Pause {overCap.length === 1 ? "it" : "them"} in LinkedIn Campaign Manager.</strong> Pause here uses the same connection, so if that is what failed, it will fail again.</p>
          <ul className="space-y-0.5 pt-0.5 text-muted-foreground">
            {overCap.map((r) => (
              <li key={r._id}>{nameOf(r)}{" · "}{moneyText(r.spendAlarm?.spend, r.currency)} of {moneyText(r.spendAlarm?.cap, r.currency)}{r.spendAlarm?.reason ? `. ${r.spendAlarm.reason.replace(/\.$/, "")}.` : "."}</li>
            ))}
          </ul>
        </AlarmBox>
      )}
      {flight && (
        <AlarmBox role="status" label="Campaigns past their end date">
          <p className="font-semibold text-destructive-on-tint">{flight.headline}</p>
          <p className="text-muted-foreground">{flight.body}</p>
          <ul className="space-y-0.5 pt-0.5 text-muted-foreground">
            {flight.rows.map((r) => (
              <li key={r._id}>{nameOf({ _id: r._id, name: r.name ?? "Campaign" })}{" · "}{flightEndDetail(r.flightEndAlarm!, formatDeclaredAt(r.flightEndAlarm!.endsAt))}</li>
            ))}
          </ul>
        </AlarmBox>
      )}
    </>
  );
}

const ACCOUNTS_NOTE = <>Choose your ad accounts in <Link className="font-medium underline underline-offset-2" href="/dashboard/integrations">Connected accounts</Link> so Peakhour knows which of these campaigns it may start or change.</>;

/** The Campaigns page's notice: every LinkedIn campaign of the business that is past its cap or its end date. Nothing when there is none, or when LinkedIn cannot be read. */
export function LinkedInCampaignsNotice() {
  const q = useLinkedInManaged();
  const rows = (q.data?.campaigns ?? []).filter((r) => r.spendAlarm?.overCap || r.flightEndAlarm?.pastEnd);
  // No ad accounts chosen yet: which campaigns are in one of them is unknown, so none is locked. Said once, here.
  const noAccounts = Array.isArray(q.data?.accounts) && q.data.accounts.length === 0 && (q.data.campaigns ?? []).length > 0;
  if (rows.length === 0 && !noAccounts) return null;
  return <>{rows.length > 0 && <LinkedInAlarms rows={rows} link />}{noAccounts && <p className="rounded-lg border border-warning/40 bg-warning/5 px-4 py-2.5 text-sm" data-slot="linkedin-accounts-note">{ACCOUNTS_NOTE}</p>}</>;
}

/** The campaign page's notice: the alarms of this one campaign. */
export function LinkedInCampaignNotice({ id }: { id: string }) {
  const q = useLinkedInManaged();
  const row = (q.data?.campaigns ?? []).find((r) => r._id === id);
  if (!row || (!row.spendAlarm?.overCap && !row.flightEndAlarm?.pastEnd)) return null;
  return <LinkedInAlarms rows={[row]} link={false} />;
}

/** The managed row of one campaign, and whether the business may start or change it (the account it is in; MR-G1). */
export function useLinkedInRow(id: string) {
  const q = useLinkedInManaged();
  const row = (q.data?.campaigns ?? []).find((r) => r._id === id);
  const account = row ? campaignAccountState(row, q.data?.accounts) : undefined;
  return { row, account, accounts: q.data?.accounts, locked: Boolean(account && (account.notUsed || account.unconfirmed)), isPending: q.isPending };
}

/**
 * Overview extras for a LinkedIn campaign: qualified leads and what each cost (counted, never charged), when the figures were last refreshed, and the ad account the campaign is in.
 * A campaign in an account the business does not use can be paused, not started or retargeted, and says so.
 */
export function LinkedInOverviewExtras({ id }: { id: string }) {
  const { row, account, accounts } = useLinkedInRow(id);
  if (!row) return null;
  const perf = row.performance;
  const spent = row.budget?.spent ?? perf?.spend;
  const q = perf?.qualifiedLeads;
  const synced = perf?.lastUpdated ? new Date(perf.lastUpdated) : undefined;
  const syncedText = synced && !Number.isNaN(synced.getTime()) ? formatInBusinessZone(synced, undefined, { dateStyle: "medium", timeStyle: "short" }) : undefined;
  return (
    <div className="space-y-2" data-slot="linkedin-overview-extras">
      <TileGrid>
        <Tile label="Qualified leads" value={q ? fmtNum(q) : undefined} na={q ? undefined : "No lead has been scored as qualified yet"} source="Scored by Peakhour, never charged · leads land in your Inbox" />
        <Tile label="Cost per qualified lead" value={q && spent !== undefined ? moneyText(spent / q, row.currency) : undefined} na={q && spent !== undefined ? undefined : "Needs a qualified lead to work out"} source="Ad spend divided by qualified leads" />
      </TileGrid>
      <p className="text-micro text-muted-foreground">
        {syncedText ? `Figures last refreshed from LinkedIn ${syncedText}.` : "Figures have not been refreshed from LinkedIn yet."}
        {account?.line ? ` ${account.line}.` : ""}
      </p>
      {Array.isArray(accounts) && accounts.length === 0 && <p className="text-sm text-muted-foreground">{ACCOUNTS_NOTE}</p>}
      {account?.notUsed && <p className="text-sm font-medium text-warning-on-tint">This campaign is in an ad account this business does not use. It can be paused here, not started or changed.</p>}
      {account?.unconfirmed && <p className="text-sm font-medium text-warning-on-tint">Peakhour cannot confirm which ad account this campaign is in. It can be paused here, not started or changed.</p>}
    </div>
  );
}

/**
 * The audience the campaign holds, said out loud (Settings tab): who chose it and on what evidence, readable chips (never ids), and the size LinkedIn reports.
 * One click on "Looks right" records that a person agreed; "Choose a saved audience" and "Save as an audience" use the audience library. Nothing here starts spend.
 * The audience rows above change the targeting through Review and save; this block reads what the campaign holds now.
 */
export function LinkedInAudienceCard({ id, canChange }: { id: string; canChange: boolean }) {
  const qc = useQueryClient();
  const { row, locked } = useLinkedInRow(id);
  const [saveOpen, setSaveOpen] = React.useState(false);
  const [libraryOpen, setLibraryOpen] = React.useState(false);
  const [targetingOpen, setTargetingOpen] = React.useState(false);
  const confirm = useMutation({
    mutationFn: () => linkedInAdsApi.confirmAudience(id),
    onSuccess: (res) => { toast.success(res.alreadyConfirmed ? "Already noted. Thanks." : "Noted. We will stop calling this one unreviewed."); void qc.invalidateQueries({ queryKey: LINKEDIN_MANAGED_KEY }); },
    onError: (err) => toastUnhandledApiError(err, "record that you approved this audience"),
  });
  if (!row) return null;
  const prov = row.targetingProvenance;
  const claim = audienceClaim(row.audienceOrigin);
  const unconfirmed = claim === "auto_unconfirmed";
  const unverified = claim === "unverified";
  // Reach is left out when the record may no longer describe the targeting: a stale size is worse than none.
  const reach = unverified ? null : reachLine(prov?.reach);
  const platformSet = Boolean(row.platformCampaignId) && !["archived", "completed"].includes(row.status);
  const mayChange = canChange && !locked && platformSet;
  return (
    <section className="space-y-2 rounded-lg border bg-card p-4" data-slot="linkedin-audience">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-base font-semibold">Who sees it</h2>
        {prov?.basis?.length ? (unverified || claim === "unclaimed" ? <StatusPill tone="med">Audience</StatusPill> : unconfirmed ? <StatusPill tone="info">Auto-selected from your business</StatusPill> : <StatusPill tone="ok">{claim === "user_set" ? "You chose this" : "You approved this"}</StatusPill>) : null}
        {reach && <span className="text-micro text-muted-foreground">{reach}</span>}
      </header>
      {prov?.basis?.length ? (
        <ul className="space-y-1 text-sm">
          {prov.basis.map((b) => (
            <li key={b.attribute} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-micro text-muted-foreground">{attributeLabel(b.attribute)}</span>
              {b.values.map((v, i) => <span key={`${b.attribute}:${i}:${v}`} className="rounded-full border px-2 py-0.5 text-micro">{v}</span>)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Peakhour holds no record of who this campaign targets. The audience rows below show what it was started with.</p>
      )}
      {unverified && <p className="text-micro text-muted-foreground">This is what we last recorded. We cannot confirm it still describes the campaign&rsquo;s current audience, so we are not saying who chose it.</p>}
      {row.status === "draft" && !prov?.basis?.length && mayChange && <p className="text-micro text-muted-foreground">Set the audience before starting the campaign: LinkedIn refuses delivery without one.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {unconfirmed && <><span className="text-micro text-muted-foreground">You can change it, or tell us it is right and we will learn from that.</span><SdkButton className={SMALL_BTN_CLS} disabled={confirm.isPending || !canChange || locked} onClick={() => confirm.mutate()}>{confirm.isPending ? "Saving" : "Looks right"}</SdkButton></>}
        {mayChange && <SdkButton className={SMALL_BTN_CLS} onClick={() => setLibraryOpen(true)}>Choose a saved audience</SdkButton>}
        {prov?.basis?.length && !unverified ? <SdkButton className={SMALL_BTN_CLS} onClick={() => setSaveOpen(true)}>Save as an audience</SdkButton> : null}
      </div>
      {!canChange && <p className="text-micro text-muted-foreground">Changing the audience of a campaign needs the owner or an admin.</p>}
      {saveOpen && <SaveAudienceDialog open={saveOpen} onOpenChange={setSaveOpen} campaignId={row._id} campaignName={row.name} />}
      {libraryOpen && <UseSavedAudienceDialog open={libraryOpen} onOpenChange={setLibraryOpen} campaignId={row._id} campaignName={row.name} platform={row.platform} objective={row.objective} onApplied={() => void qc.invalidateQueries({ queryKey: LINKEDIN_MANAGED_KEY })} onBuildByHand={() => setTargetingOpen(true)} />}
      {targetingOpen && <TargetingDialog open={targetingOpen} onOpenChange={setTargetingOpen} campaign={row} />}
    </section>
  );
}
