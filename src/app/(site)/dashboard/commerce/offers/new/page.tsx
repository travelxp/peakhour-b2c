import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CreateOfferPage } from "@/components/commerce/create-offer-page";

export const metadata: Metadata = {
  title: "Create an offer · Commerce",
};

/** Commerce › Offers › Create an offer (approved page `commerce-offer-new`, owner 2026-12-24). Looking and changing are free; only the approval charges. */
export default function Page() {
  return (
    <PageShell width="standard">
      <Link href="/dashboard/commerce/offers" className="w-fit text-sm text-muted-foreground hover:text-foreground">‹ Offers</Link>
      <PageHeader title="Create an offer" description="Say it in a sentence or pick it below. Looking and changing are free." />
      <CreateOfferPage />
    </PageShell>
  );
}
