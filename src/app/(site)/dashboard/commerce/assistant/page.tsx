import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WindowPicker } from "@/components/console/window-picker";
import { AssistantPage } from "@/components/commerce/assistant-page";
import { AssistantPageDescription } from "@/components/commerce/assistant-page-description";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Shopper assistant · Commerce",
};

/**
 * Commerce › Shopper assistant (T4). Try it as a shopper, review the Answers it uses, and add answers to what it couldn't answer.
 * The old Knowledge base route redirects to the Answers tab.
 */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Shopper assistant"
        description={<AssistantPageDescription />}
        actions={
          <WhenStore>
            <Suspense fallback={null}><WindowPicker /></Suspense>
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
