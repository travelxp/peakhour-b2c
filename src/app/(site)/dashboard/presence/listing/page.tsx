import type { Metadata } from "next";
import { ListingPage } from "@/components/presence/listing-page";

export const metadata: Metadata = { title: "Listing" };

export default function Page() {
  return <ListingPage />;
}
