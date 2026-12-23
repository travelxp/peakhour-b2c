"use client";

import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { integrationsAckHref, isAckRequiredCode } from "@/lib/overseas-ack";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { deskKeys } from "@/hooks/use-desk-settings";
import { api, ApiError } from "@/lib/api";
import { updateProfile, type UserPreferences } from "@/lib/auth";
import { TimeZoneCombobox } from "@/components/ui/time-zone-combobox";
import { Switch } from "@/components/ui/switch";
import { browserZone } from "@/lib/time-zones";
import { INDIAN_NUMBER_FORMAT, WESTERN_NUMBER_FORMAT, effectiveNumberFormat, isIndianFormat } from "@/lib/settings-general";
import { numberLocaleForCountry } from "@/lib/locale";
import { DASHBOARD_ORG_KEY, useBusinessCategoryLabel, useCanChangeCategory, type DashboardOrgPlanSummary } from "@/hooks/use-dashboard-org";
import { activeBusiness, planRowLabel } from "@/lib/plan-status";
// Shared with every other surface the OAuth callback can return to
// (?returnTo=), so a new provider is labelled once, not per page.
import { formatProviderName } from "@/lib/provider-names";
import { metaConnectNoticeMessage } from "@/lib/meta-connect-notice";
import { IntegrationFitAttention } from "@/components/integrations/integration-fit-attention";
import { RequestReviewButton } from "@/components/integrations/request-review-button";
import { CreateWorkspaceButton } from "@/components/integrations/create-workspace-button";
import { openFeedback } from "@/lib/dashboard-events";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/console/page-states";
import { addressLine, addressToForm, addressUpdate, EMPTY_ADDRESS_FORM, type AddressForm, type BusinessAddress } from "@/lib/business-address";
import { useCommerceSummary } from "@/hooks/use-commerce-summary";
import { DrivePrivacyCard } from "@/components/drive/drive-privacy-card";
import { driveAbilities } from "@/lib/drive/files-state";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Building2,
  Tags,
  CheckCircle2,
  AlertCircle,
  Pencil,
  X,
  Plus,
  Globe2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

/** `/v1/dashboard/org`; the plan row reads its `subscription` / `products`
 *  through `planRowLabel` (`planDisplayName`), as the top-bar badge does (D19, P4.7). */
interface OrgDetails extends Pick<DashboardOrgPlanSummary, "subscription" | "products"> {
  _id: string;
  name: string;
  slug: string;
  businessType?: string;
  websiteUrl?: string;
  adPlatforms?: {
    linkedin?: {
      connected?: boolean;
      adAccountName?: string;
      linkedInProfileName?: string;
      connectedAt?: string;
    };
  };
  budget?: {
    monthly?: number;
    dailyCap?: number;
    currency?: string;
  };
  guardrails?: {
    maxDailySpend?: number;
    maxCAC?: number;
    minAIScore?: number;
  };
  taxonomy?: {
    sectors?: string[];
    generatedAt?: string;
  } | null;
  location?: {
    country?: string;
  } | null;
  /** The business's postal address; null when none is saved. */
  address?: BusinessAddress | null;
  onboarding?: {
    completed?: boolean;
  };
  createdAt?: string;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsLoading />}>
      <SettingsContent />
    </Suspense>
  );
}

function SettingsLoading() {
  return (
    <PageShell width="narrow">
      <div className="flex justify-center py-12" role="status" aria-label="Loading settings">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
      </div>
    </PageShell>
  );
}

function SettingsContent() {
  const { org, orgs, business, entitlements, user, refreshUser } = useAuth();
  const active = activeBusiness(entitlements, business);
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [orgDetails, setOrgDetails] = useState<OrgDetails | null>(null);
  // FR: the category in words, with a way to change it for an owner or admin (it lives on "Your business").
  const canChangeCat = useCanChangeCategory();
  // from the shared query the "Your business" card invalidates, not this page's once-loaded copy, which goes stale while the page stays open
  const categoryText = useBusinessCategoryLabel();
  const categoryValue = categoryText ? (
    <span className="inline-flex items-center gap-2">
      {categoryText}
      {canChangeCat ? (
        <Link href="/dashboard/growth/campaigns/audiences/business" className="text-xs font-normal underline underline-offset-2">
          Edit
        </Link>
      ) : null}
    </span>
  ) : undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // "Try again" on a failed settings read re-runs the details effect.
  const [reloadTick, setReloadTick] = useState(0);
  // The store currency (read only): the store's own, never the legacy ad-budget field.
  const storeCurrency = useCommerceSummary().data?.store.currency ?? null;
  const [justConnectedProvider, setJustConnectedProvider] = useState<string | null>(null);
  // Set beside `justConnectedProvider` from the callback's `?meta_notice=`.
  const [metaNotice, setMetaNotice] = useState<string | null>(null);
  // Set when the OAuth callback flags a multi-page LinkedIn connect
  // (`select_page=1`): the connected member admins several Company
  // Pages, and the auto-seeded default needs human confirmation.
  const [selectPagePrompt, setSelectPagePrompt] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  // Raw context for a brand_mismatch block, so the user can dispute it ("request
  // a review"). Null unless the last connect was blocked as a wrong brand.
  const [mismatchContext, setMismatchContext] = useState<{
    provider: string;
    anchor: string | null;
    candidate: string | null;
  } | null>(null);

  // Edit state
  const [editingBusiness, setEditingBusiness] = useState(false);
  // Which /v1/dashboard/org fetch is the latest (the details effect).
  const detailsRequest = useRef(0);
  const [saving, setSaving] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  // Display: the time zone and the Indian number format are the signed-in person's preferences (the same ones Preferences edits).
  const [zoneEdit, setZoneEdit] = useState<string | null>(null);
  const [indianEdit, setIndianEdit] = useState<boolean | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editSectors, setEditSectors] = useState<string[]>([]);
  const [editCountry, setEditCountry] = useState("");
  const [editAddress, setEditAddress] = useState<AddressForm>(EMPTY_ADDRESS_FORM);

  async function handleRescanCatalog() {
    setRescanning(true);
    try {
      const r = await api.post<{
        grounded: boolean;
        reason?: string;
        businessCategory?: string;
        productCount?: number;
      }>("/v1/dashboard/reground-catalog");
      if (r.grounded) {
        const updated = await api.get<OrgDetails>("/v1/dashboard/org");
        setOrgDetails(updated);
        // the re-scan may have changed the category, which is read from the shared query
        void queryClient.invalidateQueries({ queryKey: [DASHBOARD_ORG_KEY] });
        const cat = r.businessCategory ? ` — ${r.businessCategory.replace(/_/g, " ")}` : "";
        toast.success(`Updated from your ${r.productCount ?? ""} products${cat}`.replace("  ", " "));
      } else if (r.reason === "empty_catalog") {
        toast.error("No products synced yet. Sync your store first, then re-scan.");
      } else {
        toast.message("Nothing to update from your catalogue right now.");
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Re-scan failed. Please try again.");
    } finally {
      setRescanning(false);
    }
  }

  async function handleSaveBusinessDetails() {
    setSaving(true);
    setError("");
    try {
      const updates: Record<string, unknown> = {};
      if (editName && editName !== orgDetails?.name) updates.name = editName;
      if (editType !== (orgDetails?.businessType || "")) updates.businessType = editType;
      if (editUrl !== (orgDetails?.websiteUrl || "")) updates.websiteUrl = editUrl;
      if (JSON.stringify(editSectors) !== JSON.stringify(orgDetails?.taxonomy?.sectors || [])) {
        updates.taxonomy = { sectors: editSectors };
      }
      // Country drives onboarding's seasonal-pack lookup. Sending only
      // when changed avoids overwriting with the same value (the api
      // upper-cases before persistence, so a same-value send is a no-op
      // but still bumps updatedAt).
      const currentCountry = (orgDetails?.location?.country || "").toUpperCase();
      const nextCountry = editCountry.trim().toUpperCase();
      if (nextCountry && nextCountry !== currentCountry) {
        updates.countryCode = nextCountry;
      }

      const addr = addressUpdate(editAddress, orgDetails?.address);
      if (!addr.ok) {
        setError(addr.message);
        return;
      }
      if (addr.value !== undefined) updates.address = addr.value;

      if (Object.keys(updates).length === 0) {
        setEditingBusiness(false);
        return;
      }

      await api.put("/v1/dashboard/org", updates);
      const updated = await api.get<OrgDetails>("/v1/dashboard/org");
      setOrgDetails(updated);
      setEditingBusiness(false);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Failed to save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const savedZone = user?.preferences?.timezone || browserZone() || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const savedIndian = isIndianFormat(effectiveNumberFormat(user?.preferences?.numberFormat, numberLocaleForCountry(business?.country)));
  const zone = zoneEdit ?? savedZone;
  const indian = indianEdit ?? savedIndian;
  const prefsDirty = (zoneEdit !== null && zoneEdit !== savedZone) || (indianEdit !== null && indianEdit !== savedIndian);

  /** The one Save: the business details (when they are being edited) and the display choices, together. */
  async function handleSaveAll() {
    setSavingAll(true);
    setError("");
    try {
      if (editingBusiness) await handleSaveBusinessDetails();
      if (prefsDirty && user?.name) {
        await updateProfile({
          name: user.name,
          preferences: {
            ...(user.preferences ?? {}),
            timezone: zone || undefined,
            // ★WRITTEN ONLY WHEN THE PERSON TOUCHED THE SWITCH (review round 2): saving the time zone alone must not turn the country default into a stored choice.
            // Off saves an EXPLICIT Western value (not a removal): a removed field falls back to the country default, which for an Indian store is Indian grouping again
            ...(indianEdit !== null ? { numberFormat: (indian ? INDIAN_NUMBER_FORMAT : user.preferences?.numberFormat && user.preferences.numberFormat !== INDIAN_NUMBER_FORMAT ? user.preferences.numberFormat : WESTERN_NUMBER_FORMAT) as UserPreferences["numberFormat"] } : {}),
          },
        });
        await refreshUser();
        // the owner's zone is the last fallback of the team clock: Create and the Inbox read it again
        await queryClient.invalidateQueries({ queryKey: deskKeys.zone(business?._id ?? "none") });
        setZoneEdit(null);
        setIndianEdit(null);
        toast.success("Settings saved");
      }
    } catch {
      toast.error("Could not save. Try again.");
    } finally {
      setSavingAll(false);
    }
  }

  useEffect(() => {
    if (searchParams?.get("integration") === "connected") {
      setJustConnectedProvider(searchParams.get("provider") ?? "");
      setMetaNotice(metaConnectNoticeMessage(searchParams.get("meta_notice")));
      setSelectPagePrompt(searchParams.get("select_page") === "1");
      // Refetch integration status everywhere immediately after a successful
      // OAuth. Otherwise the content/composer pages keep their cached
      // pre-connect state and show a stale "Connect" CTA — which invites a
      // needless reconnect that revokes the token we just issued (the
      // LinkedIn reconnect loop). These keys cover the content-hub gate and
      // the LinkedIn identity/me read.
      queryClient.invalidateQueries({ queryKey: ["content-hub-integrations"] });
      queryClient.invalidateQueries({ queryKey: ["linkedin-me"] });
      // D-03b: the outcomes page's reconnect card is the api's, in /outcomes
      //  — left stale, it invites the same needless reconnect.
      queryClient.invalidateQueries({ queryKey: ["growth-outcomes"] });
    } else if (searchParams?.get("integration") === "error") {
      const provider = searchParams.get("provider");
      const msg = searchParams.get("msg");
      const anchor = searchParams.get("anchor");
      // Missing overseas acknowledgement: the dialog lives on the Integrations
      // page, so send the merchant there instead of showing a generic error.
      if (isAckRequiredCode(msg)) {
        router.replace(integrationsAckHref(searchParams));
        return;
      }
      setConnectError(oauthErrorMessage(provider, msg, anchor));
      // Only a brand-mismatch block is disputable via "request a review".
      if (msg === "brand_mismatch" && provider) {
        setMismatchContext({ provider, anchor, candidate: searchParams.get("candidate") });
      } else {
        setMismatchContext(null);
      }
    }
  }, [searchParams, queryClient, router]);

  useEffect(() => {
    if (!org?._id) return;
    // ★Per business (P4.3b): the plan row reads this business's own lines
    //  (api#1510), so a switch to a sibling business refetches, and ★only
    //  the LATEST request lands: a response for the business switched away
    //  from, arriving after the new one, would name the sibling's plan
    //  (review R1). A request superseded by no other (the next run returned
    //  early) still lands, so `loading` always clears (review R3).
    const request = ++detailsRequest.current;
    const latest = () => request === detailsRequest.current;
    // ★An edit open on the previous business is closed: its fields hold
    //  that business's values, and Save would PUT them to this one (R3).
    setEditingBusiness(false);
    setLoading(true);
    setError("");
    api
      .get<OrgDetails>("/v1/dashboard/org")
      .then((d) => {
        if (latest()) setOrgDetails(d);
      })
      .catch(() => {
        if (latest()) setError("Failed to load settings. Please try again.");
      })
      .finally(() => {
        if (latest()) setLoading(false);
      });
  }, [org?._id, business?._id, reloadTick]);

  if (loading) {
    return <SettingsLoading />;
  }

  return (
    <PageShell width="narrow">
      <PageHeader
        title="General"
        description="Details about this business that Peakhour uses in posts, replies, invoices and reports."
        actions={<Button variant="outline" onClick={() => openFeedback()}>Contact support</Button>}
      />

      {justConnectedProvider !== null && metaNotice === null && (
        <div className="flex items-center gap-2 rounded-lg bg-success/10 border border-success/20 p-4 text-sm text-success-on-tint">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {formatProviderName(justConnectedProvider)} connected successfully!
        </div>
      )}

      {/* A Meta connect that stored no Page, or no Instagram-linked Page: the
          next step, not a success (lib/meta-connect-notice). */}
      {justConnectedProvider !== null && metaNotice !== null && (
        <div role="status" className="flex items-start gap-2 rounded-lg bg-warning/10 border border-warning/30 p-4 text-sm text-warning-on-tint">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{metaNotice}</span>
        </div>
      )}

      {selectPagePrompt && (
        <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-warning-on-tint">
          <p className="font-medium">Which Company Page belongs to this business?</p>
          <p>
            Your LinkedIn account manages several Company Pages. Posts publish
            as the page mapped to this business, so please confirm which page
            that should be.
          </p>
          <Link
            href="/dashboard/integrations?manage_pages=1"
            className="w-fit font-medium underline underline-offset-2 hover:no-underline"
          >
            Choose your Company Page
          </Link>
        </div>
      )}

      {connectError !== null && (
        <div className="flex flex-col gap-2 rounded-lg bg-destructive/10 border border-destructive/20 p-4 text-sm text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {connectError}
          </div>
          {mismatchContext && (
            <div className="flex flex-wrap gap-2 pl-6">
              <CreateWorkspaceButton
                provider={mismatchContext.provider}
                suggestedName={mismatchContext.candidate}
              />
              <RequestReviewButton
                provider={mismatchContext.provider}
                anchor={mismatchContext.anchor}
                candidate={
                  mismatchContext.candidate
                    ? { displayName: mismatchContext.candidate }
                    : undefined
                }
                variant="outline"
                className="gap-1.5"
              />
            </div>
          )}
        </div>
      )}

      {error && orgDetails && (
        <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {!orgDetails && error ? (
        <ErrorState what="your settings" onRetry={() => setReloadTick((n) => n + 1)} />
      ) : (
      <div className="space-y-6">
        {/* Wrong-brand integrations flagged by the fit-reconcile cron. Renders
            nothing when there's no pollution. */}
        <IntegrationFitAttention />
        {/* Business Details */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-muted-foreground" />
                <CardTitle>Business details</CardTitle>
              </div>
              {!editingBusiness ? (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5 text-muted-foreground"
                    disabled={rescanning}
                    title="Re-read your business details from your synced product catalogue"
                    onClick={handleRescanCatalog}
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? "animate-spin" : ""}`} />
                    {rescanning ? "Scanning…" : "Re-scan my catalogue"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5 text-muted-foreground"
                    onClick={() => {
                      setEditingBusiness(true);
                      setEditName(orgDetails?.name || "");
                      setEditType(orgDetails?.businessType || "");
                      setEditUrl(orgDetails?.websiteUrl || "");
                      setEditSectors(orgDetails?.taxonomy?.sectors || []);
                      setEditCountry(orgDetails?.location?.country || "");
                      setEditAddress(addressToForm(orgDetails?.address, orgDetails?.location?.country || ""));
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditingBusiness(false)}>
                    <X className="h-3.5 w-3.5" /> Cancel
                  </Button>
                </div>
              )}
            </div>
            <CardDescription>Your business information used by Peakhour&apos;s AI</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {editingBusiness ? (
              <>
                <EditRow label="Business name" value={editName} onChange={setEditName} />
                <SettingRow label="Slug" value={orgDetails?.slug} />
                <SettingRow label="Category" value={categoryValue} />
                <EditRow label="Type" value={editType} onChange={setEditType} />
                <EditRow label="Website" value={editUrl} onChange={setEditUrl} type="url" />
                <EditRow
                  label="Country (ISO-2)"
                  value={editCountry}
                  onChange={(v) => setEditCountry(v.toUpperCase())}
                />
                <EditRow label="Address line 1" value={editAddress.line1} onChange={(v) => setEditAddress((a) => ({ ...a, line1: v }))} />
                <EditRow label="Address line 2" value={editAddress.line2} onChange={(v) => setEditAddress((a) => ({ ...a, line2: v }))} />
                <EditRow label="City" value={editAddress.city} onChange={(v) => setEditAddress((a) => ({ ...a, city: v }))} />
                <EditRow label="State or region" value={editAddress.region} onChange={(v) => setEditAddress((a) => ({ ...a, region: v }))} />
                <EditRow label="Postcode" value={editAddress.postalCode} onChange={(v) => setEditAddress((a) => ({ ...a, postalCode: v }))} />
                <EditRow label="Address country (ISO-2)" value={editAddress.country} onChange={(v) => setEditAddress((a) => ({ ...a, country: v.toUpperCase() }))} />
                <SettingRow
                  label="Subscription"
                  value={
                    <Badge variant="outline">
                      {/* The plan's NAME, not the raw billing key with a
                          "free" fallback: there is no free tier (D19), and
                          no plan reads "No plan". */}
                      {planRowLabel(orgDetails ?? undefined, active)}
                    </Badge>
                  }
                />
                <EditableSectors sectors={editSectors} onChange={setEditSectors} />
              </>
            ) : (
              <>
                <SettingRow label="Business name" value={orgDetails?.name} />
                <SettingRow label="Slug" value={orgDetails?.slug} />
                <SettingRow label="Category" value={categoryValue} />
                <SettingRow label="Type" value={orgDetails?.businessType} />
                <SettingRow label="Website" value={orgDetails?.websiteUrl} />
                <SettingRow label="Address" value={addressLine(orgDetails?.address) ?? "Not set. Use Edit to add one."} />
                <SettingRow
                  label="Country"
                  value={
                    orgDetails?.location?.country ? (
                      <span className="flex items-center gap-1.5">
                        <Globe2 className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="font-mono">{orgDetails.location.country}</span>
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        Not set — holidays & events will be limited until you pick a country
                      </span>
                    )
                  }
                />
                <SettingRow
                  label="Subscription"
                  value={
                    <Badge variant="outline">
                      {/* The plan's NAME, not the raw billing key with a
                          "free" fallback: there is no free tier (D19), and
                          no plan reads "No plan". */}
                      {planRowLabel(orgDetails ?? undefined, active)}
                    </Badge>
                  }
                />
                {orgDetails?.taxonomy?.sectors && (
                  <div>
                    <div className="flex items-center gap-1.5 mb-2">
                      <Tags className="h-3.5 w-3.5 text-muted-foreground" />
                      <p className="text-sm font-medium text-muted-foreground">AI-discovered sectors</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {orgDetails.taxonomy.sectors.map((s) => (
                        <Badge key={s} variant="secondary" className="text-xs">{s}</Badge>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        {/* Display: time zone (the shared searchable picker), the store currency (read only) and the Indian number format. */}
        <Card>
          <CardHeader>
            <CardTitle>Time and money</CardTitle>
            <CardDescription>When your day starts, and how amounts and numbers are written.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Time zone</p>
              <TimeZoneCombobox ariaLabel="Time zone" value={zone} onChange={(z) => setZoneEdit(z)} />
              <p className="text-micro text-muted-foreground">Search by city or country. Posts and reports follow this time.</p>
            </div>
            <SettingRow label="Currency" value={storeCurrency ?? <span className="text-muted-foreground">Not known yet: connect your store</span>} />
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Indian number format</p>
                <p className="text-micro text-muted-foreground">Writes 1,23,456.78 instead of 123,456.78.</p>
              </div>
              <Switch checked={indian} aria-label="Indian number format" onCheckedChange={(v) => setIndianEdit(v)} />
            </div>
          </CardContent>
        </Card>

        <DrivePrivacyCard canChange={driveAbilities(orgs.find((o) => o._id === org?._id)?.role).isAdmin} />

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={savingAll || saving || (!editingBusiness && !prefsDirty)} onClick={() => void handleSaveAll()}>
            {savingAll || saving ? "Saving" : "Save"}
          </Button>
          <span className="text-micro text-muted-foreground">Saves your business details and your time zone and number choices together.</span>
        </div>
      </div>
      )}
    </PageShell>
  );
}

// Friendly copy for the OAuth callback's ?integration=error&msg=<code>.
// Codes are emitted by peakhour-api integrations/routes.ts. Unknown codes
// fall through to a generic message so a new backend code never renders raw.
function oauthErrorMessage(provider: string | null, msg: string | null, anchor?: string | null): string {
  const name = formatProviderName(provider ?? "");
  switch (msg) {
    case "brand_mismatch":
      // The integration-fit guard blocked a different-brand account from
      // attaching to this workspace (one workspace = one business).
      return `That ${name} account looks like a different brand${anchor ? ` from ${anchor}` : ""}. To keep your content on-message, each workspace is one business — connect it to its own workspace instead.`;
    case "store_already_connected":
      return `That Shopify store is already connected to another business. Each store can be linked to one business at a time.`;
    case "invalid_shop":
      return `That doesn't look like a valid Shopify store domain. Use your permanent your-store.myshopify.com address.`;
    case "shop_mismatch":
      return `The store that approved the connection didn't match the one you entered. Please try connecting ${name} again.`;
    case "hmac_invalid":
    case "state_mismatch":
    case "state_expired":
    case "invalid_state":
      return `We couldn't verify that ${name} connection securely. Please try again.`;
    case "misconfigured":
      return `${name} isn't fully configured yet. Please contact support.`;
    default:
      return `We couldn't finish connecting ${name}. Please try again.`;
  }
}

function SettingRow({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">
        {value ?? <span className="text-muted-foreground">--</span>}
      </p>
    </div>
  );
}

function EditRow({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <p className="text-sm text-muted-foreground shrink-0">{label}</p>
      <Input type={type} value={value} onChange={(e) => onChange(e.target.value)} className="max-w-xs text-sm h-8" />
    </div>
  );
}

function EditableSectors({ sectors, onChange }: { sectors: string[]; onChange: (s: string[]) => void }) {
  const [newSector, setNewSector] = useState("");

  return (
    <div>
      <div className="flex items-center gap-1.5 mb-2">
        <Tags className="h-3.5 w-3.5 text-muted-foreground" />
        <p className="text-sm font-medium text-muted-foreground">AI-discovered sectors</p>
      </div>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {sectors.map((s, i) => (
          <Badge key={`${s}-${i}`} variant="secondary" className="text-xs gap-1 pr-1 cursor-pointer hover:bg-destructive/20">
            {s}
            <button type="button" onClick={() => onChange(sectors.filter((_, j) => j !== i))} className="ml-0.5 rounded-full p-0.5 hover:bg-destructive/30">
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          type="text"
          placeholder="Add a sector..."
          value={newSector}
          onChange={(e) => setNewSector(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && newSector.trim()) {
              e.preventDefault();
              onChange([...sectors, newSector.trim()]);
              setNewSector("");
            }
          }}
          className="text-sm h-8 max-w-xs"
        />
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1"
          disabled={!newSector.trim()}
          onClick={() => { onChange([...sectors, newSector.trim()]); setNewSector(""); }}
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
    </div>
  );
}

