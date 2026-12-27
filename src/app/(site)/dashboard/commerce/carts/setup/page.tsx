import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CartsSetupPage } from "@/components/commerce/carts-setup";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Set up cart reminders · Commerce",
};

/** Commerce › Abandoned carts › Set up (owner approved 2026-12-23): the four things that must be true before a shopper can get a reminder. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Set up cart reminders"
        description="Four things must be true before a shopper can get a reminder. Peakhour checks the first two and the test for you. The third is a Shopify setting only you can change."
        actions={<Button asChild variant="outline" size="sm"><Link href="/dashboard/commerce/carts">Back to Abandoned carts</Link></Button>}
      />
      <Suspense fallback={null}>
        <CartsSetupPage />
      </Suspense>
    </PageShell>
  );
}
