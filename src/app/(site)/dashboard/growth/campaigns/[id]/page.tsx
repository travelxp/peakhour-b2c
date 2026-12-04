import { Suspense } from "react";
import { CampaignEditScreen } from "@/components/growth-campaign/campaign-edit-screen";

/** Opens the one shell and header itself (its title is the campaign's name). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <CampaignEditScreen id={id} />
    </Suspense>
  );
}
