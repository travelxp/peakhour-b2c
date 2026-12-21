import type { Metadata } from "next";
import { Suspense } from "react";
import { WindowPicker } from "@/components/console/window-picker";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CodOrdersPage } from "@/components/commerce/cod-orders-page";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Orders · Commerce",
};

/**
 * Commerce › Orders (cash on delivery): the Shopify app's Orders page, in the dashboard. The window picker sets the figures' window (30 days on a Commerce page); Custom sends a from and to date; the api reads them in the business's time zone.
 */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Orders"
        description="Cash-on-delivery orders Peakhour confirms with the shopper on WhatsApp before you ship. The same orders and settings as the Shopify app."
        actions={<WhenStore><Suspense fallback={null}><WindowPicker compare={false} noFuture /></Suspense></WhenStore>}
      />
      <Suspense fallback={null}>
        <CodOrdersPage />
      </Suspense>
    </PageShell>
  );
}
