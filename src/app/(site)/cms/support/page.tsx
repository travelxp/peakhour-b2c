import { Suspense } from "react";
import { LoadingState } from "@/components/console/page-states";
import { StaffQueue } from "./_components/staff-queue";

export default function CmsSupportPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Support</h1>
        <p className="text-sm text-muted-foreground">Peakhour staff. Tickets from every business, the most urgent and longest waiting first.</p>
      </div>
      <Suspense fallback={<LoadingState shape="split" label="Loading the queue" />}>
        <StaffQueue />
      </Suspense>
    </div>
  );
}
