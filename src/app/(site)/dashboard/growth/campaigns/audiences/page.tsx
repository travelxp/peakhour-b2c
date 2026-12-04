import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { NotAvailableYet } from "@/components/console/page-states";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { AudiencesView } from "@/components/growth-campaign/audiences-view";

export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader title="Audiences" description="The people your ads can reach, described once in words and kept in step on every channel." />
      <CampaignsTabs />
      <AudiencesView />
      <NotAvailableYet what="customer-list audiences. They will use only customers who agreed to marketing, and are hashed before they leave Peakhour" title="Customer lists" />
    </PageShell>
  );
}
