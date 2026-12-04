import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { ProductsHeaderActions, ProductsPage } from "@/components/commerce/products-page";

export const metadata: Metadata = {
  title: "Products · Commerce",
};

/** Commerce › Products (T2, table form): every product with its listing health and whether Google shows it. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Products"
        description="Every product in your store, with how good its listing is and whether Google shows it."
        actions={<ProductsHeaderActions />}
      />
      <ProductsPage />
    </PageShell>
  );
}
