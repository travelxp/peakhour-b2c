import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WindowPicker } from "@/components/console/window-picker";
import { CommerceHome } from "@/components/commerce/commerce-home";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Button } from "@/components/ui/button";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Commerce",
};

/** Commerce home (T1): Needs you, four tiles, What Peakhour did, the Stores card. */
export default function CommercePage() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Commerce"
        description="Your store at a glance, and what Peakhour did for it."
        actions={
          <WhenStore>
            <div className="flex flex-wrap items-center gap-2">
              <Suspense fallback={null}><WindowPicker /></Suspense>
              <Button asChild>
                <Link href="/dashboard/commerce/products">Open Products</Link>
              </Button>
            </div>
          </WhenStore>
        }
      />
      <Suspense fallback={null}>
        <CommerceHome />
      </Suspense>
    </PageShell>
  );
}
