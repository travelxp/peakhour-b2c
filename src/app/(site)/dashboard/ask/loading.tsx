import { PageShell, PageHeader } from "@/components/dashboard/page-shell";
import { LoadingState } from "@/components/console/page-states";

export default function AskLoading() {
  return (
    <PageShell width="wide">
      <PageHeader title="Ask Peakhour" />
      <LoadingState shape="list" label="Loading Ask Peakhour" />
    </PageShell>
  );
}
