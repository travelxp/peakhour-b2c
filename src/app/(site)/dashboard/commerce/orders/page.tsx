import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell } from "@/components/dashboard/page-shell";
import { OrdersPage } from "@/components/commerce/orders-page";

export const metadata: Metadata = {
  title: "Orders · Commerce",
};

/**
 * Commerce › Orders: every order of the business's stores, prepaid and cash on delivery. The window picker sets the figures' window (30 days on a Commerce page); Custom sends a from and to date; the api reads them in the business's time zone.
 */
export default function Page() {
  return (
    <PageShell width="standard">
      <Suspense fallback={null}>
        <OrdersPage />
      </Suspense>
    </PageShell>
  );
}
