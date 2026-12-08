import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { TrackingView } from "@/components/growth-campaign/tracking-view";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Tracking" description="Can Peakhour see what your ads sell? Every tag, every channel and every order, checked in one place." />
      <CampaignsTabs />
      <TrackingView />
    </PageShell>
  );
}
