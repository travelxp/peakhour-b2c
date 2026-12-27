import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { CustomerListsCard } from "@/components/growth-campaign/customer-lists-card";
import { AudiencesView } from "@/components/growth-campaign/audiences-view";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Audiences" description="The people your ads can reach, described once in words and kept in step on every channel." />
      <CampaignsTabs />
      <AudiencesView />
      <CustomerListsCard />
    </PageShell>
  );
}
