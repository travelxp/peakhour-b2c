import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { NewCampaignScreen } from "@/components/growth-campaign/new-campaign-screen";
import { BackLink, Steps } from "@/components/growth-campaign/ui-bits";

export default function Page() {
  return (
    <PageShell width="narrow">
      <div>
        <BackLink href="/dashboard/growth/campaigns">Campaigns</BackLink>
        <PageHeader title="New campaign" description="Say what you want in your own words. Peakhour drafts a plan for you to check, and nothing spends until you start it." />
      </div>
      <Steps current="say" />
      <Suspense>
        <NewCampaignScreen />
      </Suspense>
    </PageShell>
  );
}
