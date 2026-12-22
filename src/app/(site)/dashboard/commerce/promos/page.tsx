import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, PageShell } from "@/components/dashboard/page-shell";
import { PromosPage } from "@/components/commerce/broadcasts";
import { Button } from "@/components/ui/button";
import { WhenStore } from "@/components/commerce/store-required";

export const metadata: Metadata = {
  title: "Promo messages · Commerce",
};

/** Commerce › Promo messages (T2): WhatsApp messages to shoppers who agreed to hear about offers, with the composer as the detail. */
export default function Page() {
  return (
    <PageShell width="standard">
      <PageHeader
        title="Promo messages"
        description="WhatsApp messages to shoppers who agreed to hear about offers."
        actions={
          <WhenStore>
            <Button asChild>
              <Link href="/dashboard/commerce/promos?item=new">Write my own</Link>
            </Button>
          </WhenStore>
        }
      />
      <PromosPage />
    </PageShell>
  );
}
