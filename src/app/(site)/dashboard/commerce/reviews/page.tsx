import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WindowPicker } from "@/components/console/window-picker";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ReviewsPage } from "@/components/commerce/reviews-page";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Product reviews · Commerce",
};

/** Commerce › Product reviews (T2 with tiles): reviews shoppers leave on your store's product pages. Google reviews live in Presence. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Product reviews"
        description={
          <>
            Reviews shoppers leave on your store&apos;s product pages. Google reviews are answered in{" "}
            <Link href="/dashboard/presence/reviews" className="underline">Presence › Reviews</Link>.
          </>
        }
        actions={<WhenStore><Suspense fallback={null}><WindowPicker /></Suspense></WhenStore>}
      />
      <Suspense fallback={null}>
        <ReviewsPage />
      </Suspense>
    </PageShell>
  );
}
