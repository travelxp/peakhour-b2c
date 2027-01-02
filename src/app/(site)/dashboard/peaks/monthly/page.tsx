import { Suspense } from "react";
import { MonthlySummaryPage } from "@/components/peaks/monthly-summary";

// The month and business are read from the address (useSearchParams), which Next requires a boundary for.
export default function PeaksMonthlyPage() {
  return (
    <Suspense fallback={null}>
      <MonthlySummaryPage />
    </Suspense>
  );
}
