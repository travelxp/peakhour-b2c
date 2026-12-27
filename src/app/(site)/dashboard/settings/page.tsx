"use client";

import { Suspense, useState } from "react";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { EmptyState, ErrorState } from "@/components/console/page-states";
import { IntegrationFitAttention } from "@/components/integrations/integration-fit-attention";
import { DrivePrivacyCard } from "@/components/drive/drive-privacy-card";
import { driveAbilities } from "@/lib/drive/files-state";
import { useCommerceSummary } from "@/hooks/use-commerce-summary";
import { useBusinessCategoryLabel, useCanChangeCategory, useDashboardOrg } from "@/hooks/use-dashboard-org";
import { FALLBACK_COUNTRY_RULES, useGeneralRules } from "@/lib/general-rules";
import { useAuth } from "@/providers/auth-provider";
import { ConnectNotices } from "./_components/connect-notices";
import { GeneralForm } from "./_components/general-form";

/**
 * Settings > General (template T5, as drawn in the Console prototype): the business's details, its address, time and money, with one Save.
 * The form is `_components/general-form.tsx`; the notices an OAuth callback leaves here are `_components/connect-notices.tsx`.
 */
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
      <PageHeader title="General" description="Details that Peakhour uses in posts, replies, invoices and reports." />
      <div className="flex justify-center py-12" role="status" aria-label="Loading settings">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-muted border-t-primary" />
      </div>
    </PageShell>
  );
}

function SettingsContent() {
  const { org, orgs, business, isLoading: authLoading } = useAuth();
  const orgQ = useDashboardOrg();
  const rulesQ = useGeneralRules();
  // the category in words, with a way to change it for an owner or admin (it has its own page)
  const categoryLabel = useBusinessCategoryLabel();
  const canChangeCategory = useCanChangeCategory();
  // The store currency (read only): the store's own, never the legacy ad-budget field.
  const currency = useCommerceSummary().data?.store.currency ?? null;
  // Bumped after a save, so the form opens again on what the api now holds.
  const [saves, setSaves] = useState(0);
  const businessName = orgQ.data?.name || business?.name || "this business";

  // The country rules only help the form check things before it sends them (the api still checks): when they cannot be read the form is still drawn, with a notice, never an error page
  const failed = orgQ.isError && !orgQ.data;
  const rulesFailed = rulesQ.isError && !rulesQ.data;
  const loading = !failed && (!orgQ.data || (!rulesQ.data && !rulesFailed));
  // ★NO BUSINESS OR ORG OPEN (once sign-in has settled): the org read is disabled and would stay "loading" for ever. Say so, as Billing does, instead of a spinner.
  if (!authLoading && (!org?._id || !business?._id)) {
    return (
      <PageShell width="narrow">
        <PageHeader title="General" description="Details that Peakhour uses in posts, replies, invoices and reports." />
        <EmptyState title="Pick a business" text="These details belong to a business. Open one to see and change them." />
      </PageShell>
    );
  }
  if (loading || authLoading) return <SettingsLoading />;

  return (
    <PageShell width="narrow">
      <PageHeader title="General" description={`Details about ${businessName} that Peakhour uses in posts, replies, invoices and reports.`} />
      <ConnectNotices />
      {failed || !orgQ.data ? (
        <ErrorState
          what="your settings"
          onRetry={() => {
            void orgQ.refetch();
          }}
        />
      ) : (
        <div className="grid gap-4 sm:gap-6">
          {/* Wrong-brand integrations flagged by the fit-reconcile cron. Renders nothing when there's no pollution. */}
          <IntegrationFitAttention />
          {rulesFailed ? (
            <p role="status" className="rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
              The list of countries and tax numbers could not be loaded, so the address and tax number are checked here only loosely. Peakhour still checks them in full when you save.{" "}
              <button type="button" className="underline underline-offset-2" onClick={() => void rulesQ.refetch()}>Try again</button>
            </p>
          ) : null}
          <GeneralForm key={`${business?._id ?? "none"}:${saves}`} org={orgQ.data} rules={rulesQ.data ?? (rulesFailed ? FALLBACK_COUNTRY_RULES : [])} currency={currency} businessName={businessName} categoryLabel={categoryLabel} canChangeCategory={canChangeCategory} onSaved={() => setSaves((n) => n + 1)} />
          <DrivePrivacyCard canChange={driveAbilities(orgs.find((o) => o._id === org?._id)?.role).isAdmin} />
        </div>
      )}
    </PageShell>
  );
}
