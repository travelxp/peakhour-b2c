import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { Memory } from "@/components/studio/memory";

/**
 * Studio › What we've learned (T3 tiles with T5 sections): is it getting better, your taste (stop using any line), the Brand Kit rules that always
 * win, and the privacy switch with Forget (asks first).
 */
export default function StudioLearnedPage() {
  return (
    <PageShell>
      <PageHeader title="What we've learned" description="What Studio has picked up from your hearts and edits, and whether it is helping. You can stop any of it." />
      <Memory />
    </PageShell>
  );
}
