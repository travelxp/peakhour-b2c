import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { RailsPage } from "@/components/commerce/rails-page";
import { NewRailButton } from "@/components/commerce/rails-new";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Smart rails · Commerce",
};

/** Commerce › Smart rails: the product shelves Peakhour keeps on your store, where they show, how they are picked and how they do. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Smart rails"
        description="Rows of products Peakhour keeps up to date on your store: bought together, you may also like and gift picks. A new rail is a draft until you publish it."
        actions={<WhenStore><NewRailButton /></WhenStore>}
      />
      <RailsPage />
    </PageShell>
  );
}
