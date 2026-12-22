import { Suspense } from "react";
import { WorkingScreen } from "@/components/growth-v2/working-screen";

export default function Page() {
  // The window picker reads the address, so the page needs a Suspense boundary.
  return (
    <Suspense>
      <WorkingScreen />
    </Suspense>
  );
}
