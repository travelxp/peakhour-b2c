import { Suspense } from "react";
import { EveryCharge } from "@/components/peaks/every-charge";

// The filters are read from the address (useSearchParams), which Next requires a boundary for.
export default function PeaksChargesPage() {
  return (
    <Suspense fallback={null}>
      <EveryCharge />
    </Suspense>
  );
}
