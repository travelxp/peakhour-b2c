import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { CreativesView } from "@/components/growth-campaign/creatives-view";
import { StudioLink } from "@/components/growth-campaign/studio-link";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Ad creatives" description="Each ad is one idea with a version for every place it shows. Approve it once and it can run on every channel it fits." actions={<StudioLink />} />
      <CampaignsTabs />
      <Suspense>
        <CreativesView />
      </Suspense>
    </PageShell>
  );
}
