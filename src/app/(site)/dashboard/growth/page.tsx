import { Suspense } from "react";
import { GrowthHome } from "@/components/growth-v2/growth-home";

export default function GrowthHomePage() {
  // The window picker reads the address, so the page needs a Suspense boundary.
  return (
    <Suspense>
      <GrowthHome />
    </Suspense>
  );
}
