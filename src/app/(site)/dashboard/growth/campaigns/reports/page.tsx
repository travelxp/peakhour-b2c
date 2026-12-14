import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { GoogleReportsView } from "@/components/growth-campaign/google-reports-view";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Reports" description="Google Ads' own reports for your ad account: account, campaigns, ads, keywords, search terms and bidding strategies." />
      <CampaignsTabs />
      <Suspense>
        <GoogleReportsView />
      </Suspense>
    </PageShell>
  );
}
