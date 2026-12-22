import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { PricingHeaderActions, PricingPage, PricingProvider } from "@/components/commerce/pricing-page";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Pricing · Commerce",
};

/** Commerce › Pricing (T2): small, timed price tests on slow products, each limited by your discount ceiling and margin floor. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PricingProvider>
        <PageHeader
          title="Pricing"
          description="Small, timed price tests on slow products. Each test stops if it would go below your margin floor."
          actions={<WhenStore><PricingHeaderActions /></WhenStore>}
        />
        <PricingPage />
      </PricingProvider>
    </PageShell>
  );
}
