import { Suspense } from "react";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { WindowPicker } from "@/components/console/window-picker";
import { CampaignsTabs } from "@/components/growth-v2/campaigns-tabs";
import { TrackingView } from "@/components/growth-campaign/tracking-view";
import type { TrackingWindow } from "@/lib/api/growth";

/** The api reads 7, 28 or 90 days; a custom range in the address is read as the default 28. */
const WINDOWS: ReadonlyArray<TrackingWindow> = ["7d", "30d", "90d"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = (await searchParams).window;
  const window = WINDOWS.find((w) => w === raw) ?? "30d";
  return (
    <PageShell width="standard">
      <PageHeader
        title="Tracking"
        description="Can Peakhour see what your ads sell? Every tag, every channel and every order, checked in one place."
        actions={<WindowPicker compare={false} custom={false} />}
      />
      <CampaignsTabs />
      <Suspense>
        <TrackingView window={window} />
      </Suspense>
    </PageShell>
  );
}
