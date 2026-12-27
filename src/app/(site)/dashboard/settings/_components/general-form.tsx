"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/console/confirm-action";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { TimeZoneCombobox } from "@/components/ui/time-zone-combobox";
import { api, ApiError } from "@/lib/api";
import { updateProfile } from "@/lib/auth";
import { INDIAN_NUMBER_FORMAT, isIndianFormat } from "@/lib/settings-general";
import { useAuth } from "@/providers/auth-provider";
import { deskKeys } from "@/hooks/use-desk-settings";
import { DASHBOARD_ORG_KEY, type DashboardOrgPlanSummary } from "@/hooks/use-dashboard-org";
import {
  buildGeneralUpdate,
  checkGeneralForm,
  hasChanges,
  firstError,
  initialGeneralValues,
  regionOf,
  ruleFor,
  type GeneralCountryRule,
  type GeneralErrors,
  type GeneralField,
  type GeneralFormValues,
} from "@/lib/general-rules";

import { numberFormatter } from "@/lib/number-format";
/** "Indian rupee (₹ INR)": the store's currency in words, the symbol and the code. */
export function currencyLine(code: string): string {
  try {
    const name = new Intl.DisplayNames(["en"], { type: "currency" }).of(code) ?? code;
    const words = name.split(" ").map((w, i) => (i === 0 || w === w.toUpperCase() ? w : w.toLowerCase())).join(" ");
    const symbol = numberFormatter({ style: "currency", currency: code, currencyDisplay: "narrowSymbol" }, "en").formatToParts(0).find((p) => p.type === "currency")?.value;
    return symbol && symbol !== code ? `${words} (${symbol} ${code})` : `${words} (${code})`;
  } catch {
    return code;
  }
}

/** "Show ₹6,42,000 instead of ₹642,000": the example in the store's own currency symbol. */
export function numberFormatHint(code: string | null): string {
  let symbol = "";
  if (code) {
    try {
      symbol = numberFormatter({ style: "currency", currency: code, currencyDisplay: "narrowSymbol" }, "en").formatToParts(0).find((p) => p.type === "currency")?.value ?? "";
    } catch {
      symbol = "";
    }
  }
  return `Show ${symbol}6,42,000 instead of ${symbol}642,000`;
}

function Field({ id, label, hint, error, notice, children }: { id: string; label: string; hint?: string; error?: string; notice?: string | null; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {/* the registration on file does not match the business (the api's own words, e.g. "Your GSTIN is for Maharashtra. Add the GSTIN for Karnataka."): said beside the number, not only on a failed save */}
      {notice ? (
        <p id={`${id}-notice`} role="status" data-slot="tax-notice" className="text-xs font-medium text-foreground">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: string) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

/**
 * Settings > General (template T5): the business's details, address, time and money, with ONE Save.
 *
 * The page keeps no second copy of what the api holds: it opens with the saved values, sends only what changed (`buildGeneralUpdate`), and remounts with the fresh
 * values after a save (`onSaved`: the parent keys it). A reader below admin sees the same page read only, with the phone masked by the api, and no Save.
 * The time zone is the BUSINESS's (one value for Posts, reports and quiet hours; owner or admin). The number format is the signed-in person's own preference. One Save.
 */
export function GeneralForm({
  org,
  rules,
  currency,
  businessName,
  onSaved,
  categoryLabel = null,
  canChangeCategory = false,
}: {
  org: DashboardOrgPlanSummary;
  rules: readonly GeneralCountryRule[];
  currency: string | null;
  businessName: string;
  onSaved: () => void;
  /** The business category in words (it has its own page, so it is shown here and changed there). */
  categoryLabel?: string | null;
  canChangeCategory?: boolean;
}) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { user, refreshUser, business: biz } = useAuth();
  const canEdit = org.canEditGeneral === true;
  // ★THE FORM'S BASELINE IS TAKEN ONCE, when it opens, and moves only while nothing has been edited. A refetch (another admin saved, the window refocused) must never switch Save on, and never
  //  put a value back over a change this person made: only the fields this person changed are sent, each against the baseline they started from.
  const fresh = useMemo(() => initialGeneralValues(org), [org]);
  const [init, setInit] = useState<GeneralFormValues>(fresh);
  const [v, setV] = useState<GeneralFormValues>(fresh);
  const [seenOrg, setSeenOrg] = useState(org);
  const [zoneEdit, setZoneEdit] = useState<string | null>(null);
  // ★THE TAX NUMBER IS SENT ONLY WHEN THE PERSON TYPED IN ITS FIELD: a number that was shown (the saved one, or the saved one of another kind after a country change) is never a write
  const [taxEdited, setTaxEdited] = useState(false);
  const savedNumbers = useMemo(() => org.invoiceDetails?.taxNumbers ?? {}, [org]);
  const [indianEdit, setIndianEdit] = useState<boolean | null>(null);
  if (seenOrg !== org) {
    setSeenOrg(org);
    const untouched = !hasChanges(v, init) && zoneEdit === null && indianEdit === null && !taxEdited;
    if (untouched) {
      setInit(fresh);
      setV(fresh);
    }
  }
  const [errors, setErrors] = useState<GeneralErrors>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [rescanOpen, setRescanOpen] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // THE BUSINESS'S zone (owner or admin), one value for Posts, reports and quiet hours: never the signed-in person's own
  // ★NEVER THE BROWSER'S ZONE AS THE BUSINESS'S: with no zone in force the picker is empty and says so
  const savedZone = org.businessTimeZone?.timeZone ?? "";
  const zoneChosen = org.businessTimeZone?.chosen === true;
  // ★A ZONE THAT COULD NOT BE READ IS AN ERROR WITH A RETRY, not "no zone" (which asks to pick one) and never the browser's
  const zoneReadFailed = org.businessTimeZone?.error === true;
  const savedIndian = isIndianFormat(user?.preferences?.numberFormat);
  const zone = zoneEdit ?? savedZone;
  const indian = indianEdit ?? savedIndian;
  // a zone only WORKED OUT (nobody chose it) is pinned by choosing it: picking the one shown counts as a change
  const zoneDirty = canEdit && zoneEdit !== null && (zoneEdit !== savedZone || !zoneChosen);
  const prefsDirty = indianEdit !== null && indianEdit !== savedIndian;
  const update = useMemo(() => buildGeneralUpdate(v, init, taxEdited), [v, init, taxEdited]);
  const dirty = Object.keys(update).length > 0 || zoneDirty || prefsDirty;

  const rule = ruleFor(rules, v.country);
  const id = (f: GeneralField) => `${uid}-${f}`;
  const set = (f: GeneralField, value: string) => {
    if (f === "taxNumber") setTaxEdited(true);
    setV((x) => ({ ...x, [f]: value }));
    if (errors[f]) setErrors((e) => ({ ...e, [f]: undefined }));
  };
  const changeCountry = (code: string) => {
    const next = ruleFor(rules, code);
    const sameKind = ruleFor(rules, v.country)?.taxId?.kind === next?.taxId?.kind;
    // another country has another list of states and another kind of tax number: the typed one does not carry over, and the field shows what THIS business has saved for the new kind
    if (!sameKind) setTaxEdited(false);
    setV((x) => ({
      ...x,
      country: code,
      region: next && regionOf(next, x.region) ? x.region : "",
      taxNumber: sameKind ? x.taxNumber : next?.taxId ? savedNumbers[next.taxId.field] ?? "" : "",
    }));
    setErrors((e) => ({ ...e, country: undefined, region: undefined, postalCode: undefined, taxNumber: undefined }));
  };
  // a saved country outside the four stays choosable, as what it is
  const countryOptions = [...rules.map((r) => ({ code: r.code, name: r.name })), ...(v.country && !rule ? [{ code: v.country, name: v.country }] : [])];

  async function save() {
    setFailure(null);
    // a reader below admin changes only their own number format: the business fields are read only (and the phone is masked, so it is not checked)
    const found = canEdit ? checkGeneralForm(v, rules, init, taxEdited) : {};
    setErrors(found);
    const bad = firstError(found);
    if (bad) {
      // an error on a field that is not drawn (the tax number of a country that has none) would be silent: say it as a toast
      if (found.taxNumber && rule && !rule.taxId) toast.error(found.taxNumber);
      root.current?.querySelector<HTMLElement>(`[id="${id(bad)}"]`)?.focus();
      return;
    }
    setSaving(true);
    // WHICH PART SAVED is told when one does not: the business's own write comes first, and once it has landed the baseline moves (so a second Save sends only what is left) and the shared reads are refreshed
    let businessSaved = false;
    try {
      const business = canEdit ? { ...update, ...(zoneDirty ? { timeZone: zone } : {}) } : {};
      if (Object.keys(business).length > 0) {
        await api.put("/v1/dashboard/org", business);
        businessSaved = true;
        setInit(v);
        setTaxEdited(false);
        if (zoneDirty) {
          // the business's zone is the team clock: Create and the Inbox read it again
          await queryClient.invalidateQueries({ queryKey: deskKeys.zone(biz?._id ?? "none") });
          setZoneEdit(null);
        }
        await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === DASHBOARD_ORG_KEY });
        await queryClient.invalidateQueries({ queryKey: ["/v1/billing/profile"] });
      }
      let prefsProblem: string | null = null;
      if (prefsDirty) {
        // ★NEVER A FALSE "Saved": the number format is saved with the person's profile, which the api only takes with their name. Without one the business details above are still saved, and ONLY this is reported.
        if (!user?.name) prefsProblem = "Add your name under Account first, then save the number format.";
        else {
          try {
            await updateProfile({
              name: user.name,
              preferences: {
                ...(user.preferences ?? {}),
                // ★SWITCHING IT OFF SENDS null: an absent key would be dropped on the wire and the spread above would put the stored en-IN straight back
                numberFormat: indian ? INDIAN_NUMBER_FORMAT : user.preferences?.numberFormat === INDIAN_NUMBER_FORMAT ? null : user.preferences?.numberFormat,
              },
            });
            await refreshUser();
            setIndianEdit(null);
          } catch (err) {
            prefsProblem = err instanceof ApiError ? err.message : "The number format could not be saved. Try again in a moment.";
          }
        }
      }
      if (prefsProblem) {
        setFailure(businessSaved ? `Your business details were saved. The number format was not: ${prefsProblem}` : prefsProblem);
        return;
      }
      toast.success("Saved");
      onSaved();
    } catch (err) {
      // what the api said, in its words; a part that was saved before the failure is named
      const said = err instanceof ApiError ? err.message : "Could not save. Try again in a moment.";
      setFailure(businessSaved ? `Your business details were saved, but the rest was not: ${said}` : said);
    } finally {
      setSaving(false);
    }
  }

  // Re-scan my catalogue: the category, the type and what you sell are read again from the synced products. The page refetches after it; what was typed and not saved here stays as typed.
  async function rescan() {
    setRescanning(true);
    try {
      const r = await api.post<{ grounded: boolean; reason?: string; businessCategory?: string; productCount?: number }>("/v1/dashboard/reground-catalog");
      if (r?.grounded) {
        await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === DASHBOARD_ORG_KEY });
        const cat = r.businessCategory ? ` — ${r.businessCategory.replace(/_/g, " ")}` : "";
        toast.success(`Updated from your ${r.productCount ?? ""} products${cat}`.replace("  ", " "));
      } else if (r?.reason === "empty_catalog") {
        toast.error("No products synced yet. Sync your store first, then re-scan.");
      } else {
        toast.message("Nothing to update from your catalogue right now.");
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Re-scan failed. Please try again.");
    } finally {
      setRescanning(false);
      setRescanOpen(false);
    }
  }

  const ro = !canEdit;
  const taxId = rule?.taxId ?? null;
  return (
    <div ref={root} className="grid gap-4 sm:gap-6">
      {ro ? (
        <p role="note" className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
          Only an owner or an admin can change these details. Ask one of them, or read them here.
        </p>
      ) : null}
      <form
        className="grid gap-4 sm:gap-6"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          // a member may save their own number format; the business fields and the zone are an admin's
          if ((!ro || prefsDirty) && dirty && !saving) void save();
        }}
      >
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2">
            <CardTitle>Business details</CardTitle>
            {canEdit ? (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5 text-muted-foreground" disabled={rescanning} title="Read your category, type and what you sell again from your synced products" onClick={() => setRescanOpen(true)}>
                <RefreshCw aria-hidden className={`h-3.5 w-3.5 ${rescanning ? "animate-spin" : ""}`} />
                {rescanning ? "Scanning…" : "Re-scan my catalogue"}
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field id={id("name")} label="Business name" hint="Shown in posts, replies and on Google." error={errors.name}>
              <Input id={id("name")} value={v.name} disabled={ro} maxLength={256} aria-invalid={!!errors.name} aria-describedby={describedBy(id("name"), errors.name, "x")} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <p className="text-sm font-medium">Category</p>
                <p className="flex items-center gap-2 text-sm" data-testid="category-row">
                  {categoryLabel ?? <span className="text-muted-foreground">Not set yet</span>}
                  {canChangeCategory ? (
                    <Link href="/dashboard/growth/campaigns/audiences/business" className="text-xs font-normal underline underline-offset-2">
                      Edit
                    </Link>
                  ) : null}
                </p>
              </div>
              <Field id={id("businessType")} label="Type" hint="What kind of business it is, in your words." error={errors.businessType}>
                <Input id={id("businessType")} value={v.businessType} disabled={ro} maxLength={120} aria-describedby={describedBy(id("businessType"), errors.businessType, "x")} onChange={(e) => set("businessType", e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={id("legalName")} label="Legal name" hint="Printed on your invoices. Used on invoices for all your businesses." error={errors.legalName}>
                <Input id={id("legalName")} value={v.legalName} disabled={ro} maxLength={256} aria-describedby={describedBy(id("legalName"), errors.legalName, "x")} onChange={(e) => set("legalName", e.target.value)} />
              </Field>
              {rule && !taxId ? null : (
                <Field
                  id={id("taxNumber")}
                  label={taxId?.label ?? (v.country.trim() ? "VAT number" : "Tax number")}
                  hint={taxId ? `${taxId.hint} Used on invoices for ${businessName}.` : v.country.trim() ? `Your VAT number, as it is written on your registration. Used on invoices for ${businessName}. Peakhour checks it when you save.` : "Choose the country below to see which number applies."}
                  error={errors.taxNumber}
                  notice={org.invoiceDetails?.taxNotice ?? null}
                >
                  <Input
                    id={id("taxNumber")}
                    value={v.taxNumber}
                    disabled={ro || (!rule && !v.country.trim())}
                    maxLength={40}
                    placeholder={taxId?.example}
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-invalid={!!errors.taxNumber}
                    aria-describedby={describedBy(id("taxNumber"), errors.taxNumber, "x")}
                    onChange={(e) => set("taxNumber", e.target.value)}
                  />
                </Field>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={id("phone")} label="Phone" error={errors.phone} hint={ro ? "Shown partly hidden." : undefined}>
                <Input id={id("phone")} type="tel" inputMode="tel" value={v.phone} disabled={ro} maxLength={40} aria-invalid={!!errors.phone} aria-describedby={describedBy(id("phone"), errors.phone, ro ? "x" : undefined)} onChange={(e) => set("phone", e.target.value)} />
              </Field>
              <Field id={id("email")} label="Email for customers" error={errors.email}>
                <Input id={id("email")} type="email" value={v.email} disabled={ro} maxLength={320} aria-invalid={!!errors.email} aria-describedby={describedBy(id("email"), errors.email)} onChange={(e) => set("email", e.target.value)} />
              </Field>
            </div>
            <Field id={id("website")} label="Website" error={errors.website}>
              <Input id={id("website")} inputMode="url" value={v.website} disabled={ro} placeholder="yourshop.com" aria-invalid={!!errors.website} aria-describedby={describedBy(id("website"), errors.website)} onChange={(e) => set("website", e.target.value)} />
            </Field>
            <Field id={id("whatYouSell")} label="What you sell" hint="Separate with commas. Peakhour uses this to write in your voice and to pick holidays." error={errors.whatYouSell}>
              <Textarea id={id("whatYouSell")} rows={2} value={v.whatYouSell} disabled={ro} aria-describedby={describedBy(id("whatYouSell"), errors.whatYouSell, "x")} onChange={(e) => set("whatYouSell", e.target.value)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Address</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field id={id("street")} label="Street" error={errors.street}>
              <Input id={id("street")} value={v.street} disabled={ro} maxLength={200} autoComplete="address-line1" aria-invalid={!!errors.street} aria-describedby={describedBy(id("street"), errors.street)} onChange={(e) => set("street", e.target.value)} />
            </Field>
            <Field id={id("street2")} label="Street, second line" error={errors.street2}>
              <Input id={id("street2")} value={v.street2} disabled={ro} maxLength={200} autoComplete="address-line2" onChange={(e) => set("street2", e.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={id("city")} label="City" error={errors.city}>
                <Input id={id("city")} value={v.city} disabled={ro} maxLength={120} autoComplete="address-level2" aria-invalid={!!errors.city} aria-describedby={describedBy(id("city"), errors.city)} onChange={(e) => set("city", e.target.value)} />
              </Field>
              <Field id={id("postalCode")} label={rule?.postalLabel ?? "Postal code"} error={errors.postalCode} hint={rule ? `It looks like ${rule.postalExample}.` : undefined}>
                <Input id={id("postalCode")} value={v.postalCode} disabled={ro} maxLength={20} autoComplete="postal-code" aria-invalid={!!errors.postalCode} aria-describedby={describedBy(id("postalCode"), errors.postalCode, rule ? "x" : undefined)} onChange={(e) => set("postalCode", e.target.value)} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id={id("region")} label={rule?.regionLabel ?? "State"} error={errors.region}>
                {rule && !rule.regionOptional ? (
                  <Select value={regionOf(rule, v.region)?.name ?? ""} onValueChange={(x) => set("region", x)} disabled={ro}>
                    <SelectTrigger id={id("region")} aria-invalid={!!errors.region} aria-describedby={describedBy(id("region"), errors.region)}>
                      <SelectValue placeholder={`Choose a ${rule.regionLabel.toLowerCase()}`} />
                    </SelectTrigger>
                    <SelectContent>
                      {rule.regions.map((r) => (
                        <SelectItem key={r.code} value={r.name}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <>
                    <Input id={id("region")} value={v.region} disabled={ro || !v.country} maxLength={120} autoComplete="address-level1" list={rule?.regionOptional ? `${id("region")}-list` : undefined} placeholder={rule?.regionOptional ? "Optional" : undefined} onChange={(e) => set("region", e.target.value)} />
                    {rule?.regionOptional ? (
                      <datalist id={`${id("region")}-list`}>
                        {rule.regions.map((r) => (
                          <option key={r.code} value={r.name} />
                        ))}
                      </datalist>
                    ) : null}
                  </>
                )}
              </Field>
              <Field id={id("country")} label="Country" error={errors.country}>
                <Select value={v.country} onValueChange={changeCountry} disabled={ro}>
                  <SelectTrigger id={id("country")} aria-invalid={!!errors.country} aria-describedby={describedBy(id("country"), errors.country)}>
                    <SelectValue placeholder="Choose a country" />
                  </SelectTrigger>
                  <SelectContent>
                    {countryOptions.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Time and money</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-zone`}>Time zone</Label>
              <TimeZoneCombobox id={`${uid}-zone`} ariaLabel="Time zone" value={zone} disabled={ro} onChange={(z) => setZoneEdit(z)} />
              {/* ★NO ZONE IN FORCE (none chosen, none from the store, no country default): ask for one, never fill in the browser's */}
              {zoneReadFailed ? (
                <p role="alert" data-slot="zone-error" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
                  We could not read your business time zone.
                  <button type="button" className="underline underline-offset-2" onClick={() => void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === DASHBOARD_ORG_KEY })}>
                    Try again
                  </button>
                </p>
              ) : null}
              {!savedZone && !zone && !zoneReadFailed ? (
                <p role="status" data-slot="zone-pick" className="text-sm font-medium text-foreground">
                  Pick your business time zone
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">Search by city or country. Posts, reports and quiet hours follow this time. Cart reminders follow the shopper&apos;s local time.{org.businessTimeZone && !zoneReadFailed && !org.businessTimeZone.chosen ? " Worked out from your store until you choose one." : ""}</p>
            </div>
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Store currency</p>
              {currency ? <p className="text-sm">{currencyLine(currency)}</p> : <p className="text-sm text-muted-foreground">Not known yet. Connect your store and it is read from there.</p>}
              <p className="text-xs text-muted-foreground">Read from your store. Sales and ad spend are shown in this currency. Peaks are never shown in a currency.</p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor={`${uid}-indian`}>Indian number format</Label>
                <p className="text-xs text-muted-foreground">{numberFormatHint(currency)}</p>
              </div>
              <Switch id={`${uid}-indian`} checked={indian} aria-label="Indian number format" onCheckedChange={(x) => setIndianEdit(x)} />
            </div>
          </CardContent>
        </Card>

        {failure ? (
          <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            {failure}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          {/* the number format is the person's own, so a reader below admin may still change it and save */}
          <Button type="submit" disabled={saving || !dirty || (ro && !prefsDirty)}>
            {saving ? "Saving" : "Save"}
          </Button>
          <span className="text-xs text-muted-foreground">Legal name applies to all your businesses; everything else to {businessName} only.</span>
        </div>
      </form>
      <ConfirmAction
        open={rescanOpen}
        onOpenChange={setRescanOpen}
        title="Re-scan your catalogue?"
        what="Peakhour reads your synced products again and may change your category, your type and what you sell. Your name, address and tax details are not touched. What you have typed here and not saved stays as you typed it."
        stops="It is quick, and you can edit anything it changes."
        cost="No Peaks are used."
        confirmLabel="Re-scan"
        cancelLabel="Not now"
        pending={rescanning}
        onConfirm={() => void rescan()}
      />
    </div>
  );
}
