import type { Metadata } from "next";
import { Suspense } from "react";
import { WindowPicker } from "@/components/console/window-picker";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { CartsPage } from "@/components/commerce/win-back";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Abandoned carts · Commerce",
};

/** Commerce › Abandoned carts (T3 with a T5 section): WhatsApp reminders to shoppers who left a cart, and what they brought back. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Abandoned carts"
        description="Peakhour sends a WhatsApp reminder to shoppers who leave a cart, if they agreed to messages."
        actions={<WhenStore><Suspense fallback={null}><WindowPicker /></Suspense></WhenStore>}
      />
      <Suspense fallback={null}>
        <CartsPage />
      </Suspense>
    </PageShell>
  );
}
