import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CartsButtonPage } from "@/components/commerce/carts-button";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Get my cart on WhatsApp · Commerce",
};

/** Commerce › Abandoned carts › Get my cart on WhatsApp (owner approved 2026-12-23): a button on the store's cart; the message the shopper sends is their consent. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Get my cart on WhatsApp"
        description="A button on your cart. The shopper taps it, WhatsApp opens with a message ready, and they send it. That message is their consent, from their own WhatsApp number. Peakhour replies with their cart."
        actions={<Button asChild variant="outline" size="sm"><Link href="/dashboard/commerce/carts">Back to Abandoned carts</Link></Button>}
      />
      <Suspense fallback={null}>
        <CartsButtonPage />
      </Suspense>
    </PageShell>
  );
}
