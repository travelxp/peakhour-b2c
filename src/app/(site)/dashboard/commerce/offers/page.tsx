import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { OffersHeaderActions, OffersPage } from "@/components/commerce/offers-page";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Offers · Commerce",
};

/** Commerce › Offers (T2): offer and campaign ideas Peakhour writes, the offers running now, and their codes. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Offers"
        description="Offer and campaign ideas Peakhour writes for your store, and the offers running now. Each idea shows the Peaks it cost. Nothing reaches your store until you approve it."
        actions={<WhenStore><OffersHeaderActions /></WhenStore>}
      />
      <OffersPage />
    </PageShell>
  );
}
