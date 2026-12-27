"use client";

import { useId } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorState } from "@/components/console/page-states";
import type { BillingProfileView } from "@/lib/api/billing-settings";
import { normalizeTaxNumber, ruleFor, type GeneralCountryRule } from "@/lib/general-rules";

export interface InvoiceDetailsValues {
  legalName: string;
  taxNumber: string;
  billingEmail: string;
}

export const detailsOf = (p: BillingProfileView | undefined): InvoiceDetailsValues => ({
  legalName: p?.billingProfile.legalName ?? "",
  taxNumber: p?.tax.number ?? "",
  billingEmail: p?.billingProfile.billingEmail ?? "",
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What the page can check before asking the api (which checks again, and also matches a GSTIN to the state). */
export function checkInvoiceDetails(v: InvoiceDetailsValues, country: string | null, rules: readonly GeneralCountryRule[] | undefined, saved?: InvoiceDetailsValues): Partial<Record<keyof InvoiceDetailsValues, string>> {
  const e: Partial<Record<keyof InvoiceDetailsValues, string>> = {};
  if (v.billingEmail.trim() && !EMAIL.test(v.billingEmail.trim())) e.billingEmail = "That email does not look right.";
  const number = normalizeTaxNumber(country ?? "", v.taxNumber);
  const rule = ruleFor(rules, country);
  const taxId = rule?.taxId;
  // ★ONLY WHAT CHANGED, AND ONLY WITH A RULE LOADED: an untouched saved number (it may sit in a disabled field) never blocks a save, no rule means the api checks it, and clearing is never an error
  const changed = !saved || normalizeTaxNumber(country ?? "", saved.taxNumber) !== number;
  if (number && changed && rule) {
    if (!taxId) e.taxNumber = "There is no tax number to enter for your country.";
    else if (!new RegExp(taxId.pattern).test(number)) e.taxNumber = `That ${taxId.label} does not look right. It looks like ${taxId.example}.`;
  }
  return e;
}

/**
 * Invoice details (Settings > Billing, as drawn): who the invoice is made out to, the tax number on it and where it is sent. Bill to is the legal name from
 * Settings > General and the number is the same one General shows: one field each, saved to the billing profile invoices read. Saved by the page's Save.
 */
export function InvoiceDetailsCard({
  query,
  value,
  onChange,
  errors,
  taxLabel,
  noTaxNumber,
  freeVat = false,
  notice = null,
  readOnly,
}: {
  query: { isLoading: boolean; isError: boolean; data?: unknown; refetch: () => unknown };
  value: InvoiceDetailsValues;
  onChange: (next: InvoiceDetailsValues) => void;
  errors: Partial<Record<keyof InvoiceDetailsValues, string>>;
  taxLabel: string | null;
  /** The country has no tax number (the USA): the field is not drawn. */
  noTaxNumber: boolean;
  /** A country with no rule here (Germany, France, ...): a free "VAT number" field, saved as the VAT id; the api checks it. */
  freeVat?: boolean;
  /** The registration on file does not match the business's state: the api's own words, beside the number. */
  notice?: string | null;
  readOnly: boolean;
}) {
  const uid = useId();
  // ★AN ERROR ONLY WHEN THERE IS NOTHING TO SHOW: a failed background refetch keeps the details already read
  if (query.isError && !query.data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Invoice details</CardTitle>
        </CardHeader>
        <CardContent>
          <ErrorState what="your invoice details" onRetry={() => void query.refetch()} />
        </CardContent>
      </Card>
    );
  }
  const set = (k: keyof InvoiceDetailsValues, v: string) => onChange({ ...value, [k]: v });
  const disabled = readOnly || query.isLoading;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Invoice details</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-bill`}>Bill to</Label>
          <Input id={`${uid}-bill`} value={value.legalName} disabled={disabled} maxLength={256} placeholder="Your company's legal name" onChange={(e) => set("legalName", e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {noTaxNumber ? null : (
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-tax`}>{freeVat ? "VAT number on invoices" : taxLabel ? `${taxLabel} on invoices` : "Tax number on invoices"}</Label>
              <Input
                id={`${uid}-tax`}
                value={value.taxNumber}
                disabled={disabled || (!taxLabel && !freeVat)}
                maxLength={40}
                spellCheck={false}
                autoCapitalize="characters"
                aria-invalid={!!errors.taxNumber}
                aria-describedby={`${uid}-tax-note`}
                onChange={(e) => set("taxNumber", e.target.value)}
              />
              <p id={`${uid}-tax-note`} role={errors.taxNumber ? "alert" : undefined} className={errors.taxNumber ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                {errors.taxNumber ?? (freeVat ? "Your VAT number. Peakhour checks it when you save." : taxLabel ? "The same number as in Settings > General." : "Add your address in Settings > General, so the number can be checked for your country.")}
              </p>
              {notice ? (
                <p role="status" data-slot="tax-notice" className="text-xs font-medium text-foreground">
                  {notice}
                </p>
              ) : null}
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-email`}>Send invoices to</Label>
            <Input id={`${uid}-email`} type="email" value={value.billingEmail} disabled={disabled} maxLength={320} aria-invalid={!!errors.billingEmail} aria-describedby={errors.billingEmail ? `${uid}-email-error` : undefined} onChange={(e) => set("billingEmail", e.target.value)} />
            {errors.billingEmail ? (
              <p id={`${uid}-email-error`} role="alert" className="text-xs text-destructive">
                {errors.billingEmail}
              </p>
            ) : null}
          </div>
        </div>
        {readOnly ? <p className="text-xs text-muted-foreground">Only an owner or an admin can change these.</p> : null}
      </CardContent>
    </Card>
  );
}
