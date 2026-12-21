import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { WindowPicker } from "@/components/console/window-picker";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { GoogleReportsView } from "@/components/growth-campaign/google-reports-view";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Reports" description="Google's own figures for your ads, down to the words people searched." actions={<WindowPicker compare={false} />} />
      <CampaignsTabs />
      <Suspense>
        <GoogleReportsView />
      </Suspense>
    </PageShell>
  );
}
