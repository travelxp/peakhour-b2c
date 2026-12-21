import type { Metadata } from "next";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { StockHeaderActions, StockPage, StockProvider } from "@/components/commerce/stock-page";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import { WhenStore } from "@/components/commerce/store-required";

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
          description={`What will run out, and how much to reorder. Checked every day by itself, free. Days of stock use the last ${COMMERCE_WINDOW_DAYS} days' sales pace.`}
          actions={<WhenStore><StockHeaderActions /></WhenStore>}
        />
        <StockPage />
      </StockProvider>
    </PageShell>
  );
}
