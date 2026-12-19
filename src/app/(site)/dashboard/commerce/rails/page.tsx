import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { RailsPage } from "@/components/commerce/rails-page";

export const metadata: Metadata = {
  title: "Smart rails · Commerce",
};

/** Commerce › Smart rails: the product shelves Peakhour keeps on your store, where they show, how they are picked and how they do. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Smart rails"
        description="Shelves of products on your store that Peakhour keeps fresh. A new rail is a draft until you publish it, and nothing here changes your store without you."
      />
      <RailsPage />
    </PageShell>
  );
}
