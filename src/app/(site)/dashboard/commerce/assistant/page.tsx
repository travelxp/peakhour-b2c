import type { Metadata } from "next";
import { CommerceAssistantPreview } from "@/components/commerce/assistant-preview";
import { AssistantPageDescription } from "@/components/commerce/assistant-page-description";
import { PageShell, PageHeader } from "@/components/dashboard/page-shell";

export const metadata: Metadata = {
  title: "Shopper assistant · Commerce",
};

/**
 * Commerce → Assistant preview (shopify-app-submission-plan.md §S5).
 * Try the catalog-grounded shopper assistant against your connected store's
 * real catalog, right from the dashboard — no live WhatsApp number needed.
 */
export default function CommerceAssistantPreviewPage() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Shopper assistant"
        description={<AssistantPageDescription />}
      />
      <CommerceAssistantPreview />
    </PageShell>
  );
}
