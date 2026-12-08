import { Suspense } from "react";
import { CampaignsScreen } from "@/components/growth-v2/campaigns-screen";

export default function Page() {
  // The window picker, the tab strip and the channel panels read the address, so the page needs a Suspense boundary.
  return (
    <Suspense>
      <CampaignsScreen />
    </Suspense>
  );
}
