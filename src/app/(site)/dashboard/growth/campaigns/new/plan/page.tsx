import { Suspense } from "react";
import { PlanScreen } from "@/components/growth-campaign/plan-screen";

/** The plan lives in `components/growth-campaign/plan-screen.tsx`, which opens the one shell and header (its title is the plan's name). */
export default function Page() {
  return (
    <Suspense>
      <PlanScreen />
    </Suspense>
  );
}
