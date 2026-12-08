import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";

export default function InboxLoading() {
  return (
    <PageShell width="wide">
      <PageHeader title="Conversations" />
      <LoadingState shape="split" label="Loading conversations" />
    </PageShell>
  );
}
