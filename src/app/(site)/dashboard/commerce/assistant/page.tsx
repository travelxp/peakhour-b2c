import type { Metadata } from "next";
import Link from "next/link";
import { AssistantPage } from "@/components/commerce/assistant-page";
import { AssistantPageDescription } from "@/components/commerce/assistant-page-description";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Shopper assistant · Commerce",
};

/**
 * Commerce › Shopper assistant. Five tabs kept in the address: Try it, Answers, Left to confirm, Knowledge base, Where it's on.
 * The old Knowledge base route opens the Knowledge base tab. The reporting window is the last 30 days (no picker).
 */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Shopper assistant"
        description={<AssistantPageDescription />}
        actions={
          <WhenStore>
            <Button asChild variant="outline">
              <Link href="/dashboard/settings/autonomy">Pause in Settings › Autonomy</Link>
            </Button>
          </WhenStore>
        }
      />
      <AssistantPage />
    </PageShell>
  );
}
