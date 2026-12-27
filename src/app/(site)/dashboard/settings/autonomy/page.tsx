import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { AutonomyScreen } from "./_components/autonomy-screen";

export default function Page() {
  return (
    <PageShell width="narrow">
      <PageHeader title="Autonomy" description="How much each part of Peakhour may do on its own, how much it may spend, and its limits. One place for every agent." />
      <AutonomyScreen />
    </PageShell>
  );
}
