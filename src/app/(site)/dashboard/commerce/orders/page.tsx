import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CodOrdersPage } from "@/components/commerce/cod-orders-page";

export const metadata: Metadata = {
  title: "Orders · Commerce",
};

/** Commerce › Orders (cash on delivery): the Shopify app's Orders page, in the dashboard. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Orders (cash on delivery)"
        description="What Peakhour did with your cash-on-delivery orders: the ones it is holding, the recent ones, and the settings."
      />
      <CodOrdersPage />
    </PageShell>
  );
}
