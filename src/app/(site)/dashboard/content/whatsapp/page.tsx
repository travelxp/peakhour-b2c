import Link from "next/link";
import { WhatsAppEmbeddedSignup } from "@/components/integrations/whatsapp-embedded-signup";
import { ChannelPage } from "@/components/content/channel-page";
import { WaTemplateApprovals } from "@/components/integrations/wa-template-approvals";

type ConnectSource = "peakhour" | "shopify" | "wordpress";

interface Props {
  // Deep links from a connected store carry ?shop=<domain>&source=shopify so
  // the WABA binds to THAT store's business, not whichever workspace this
  // dashboard tab last had active. Next 16: searchParams is a Promise.
  searchParams: Promise<{ shop?: string; source?: string }>;
}

function normalizeSource(raw?: string): ConnectSource {
  return raw === "shopify" || raw === "wordpress" ? raw : "peakhour";
}

export default async function WhatsAppConnectPage({ searchParams }: Props) {
  const { shop, source } = await searchParams;
  const trimmedShop = shop?.trim();

  return (
    <ChannelPage channel="whatsapp" width="standard" description="Connect your WhatsApp Business account to message customers: order updates, reminders and support." manageLabel="Set up">

      <WhatsAppEmbeddedSignup
        shop={trimmedShop || undefined}
        source={normalizeSource(source)}
      />

      <WaTemplateApprovals />

      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-medium">Message templates</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Draft, policy-check, and submit WhatsApp templates for approval — with a live preview.
        </p>
        <Link
          href="/dashboard/content/whatsapp/templates"
          className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
        >
          Open the Template Studio →
        </Link>
      </div>

      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-medium">Results</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Support results, resolved conversations, and orders your assistant helped with. These are figures for your information.
        </p>
        <Link
          href="/dashboard/inbox?tab=insights"
          className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
        >
          See how conversations are going →
        </Link>
      </div>
    </ChannelPage>
  );
}
