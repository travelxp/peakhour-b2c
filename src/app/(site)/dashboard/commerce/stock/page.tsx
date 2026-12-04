import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { StockHeaderActions, StockPage, StockProvider } from "@/components/commerce/stock-page";

export const metadata: Metadata = {
  title: "Stock · Commerce",
};

/** Commerce › Stock (T2): what will run out and how much to reorder, from the last sales pace. */
export default function Page() {
  return (
    <PageShell width="standard">
      <StockProvider>
        <PageHeader
          title="Stock"
          description="What will run out, and how much to reorder. Days of stock use your recent sales pace."
          actions={<StockHeaderActions />}
        />
        <StockPage />
      </StockProvider>
    </PageShell>
  );
}
