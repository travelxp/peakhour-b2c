import type { Metadata } from "next";
import { OfferResultsPage } from "@/components/commerce/offer-results";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Offer results · Commerce",
};

/** Opens the one shell and header itself (its title is the offer's name). Commerce › Offers › Offer results (OF-5): one offer's orders, sales, discount and profit, the same days before it started, and its measured result. Free to view. */
export default async function Page({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  return (
    <WhenStore>
      <OfferResultsPage campaignId={campaignId} />
    </WhenStore>
  );
}
