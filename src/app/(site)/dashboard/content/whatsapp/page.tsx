import { WhatsAppOverview } from "@/components/whatsapp/whatsapp-overview";

type ConnectSource = "peakhour" | "shopify" | "wordpress";

interface Props {
  // Deep links from a connected store carry ?shop=<domain>&source=shopify so the WABA binds to THAT store's business, not whichever
  // workspace this dashboard tab last had active. Next 16: searchParams is a Promise.
  searchParams: Promise<{ shop?: string; source?: string }>;
}

function normalizeSource(raw?: string): ConnectSource {
  return raw === "shopify" || raw === "wordpress" ? raw : "peakhour";
}

/** Content > WhatsApp. The page is `components/whatsapp/whatsapp-overview.tsx`: what is stopping WhatsApp first, then the numbers, the messages and the connection. */
export default async function WhatsAppPage({ searchParams }: Props) {
  const { shop, source } = await searchParams;
  return <WhatsAppOverview shop={shop?.trim() || undefined} source={normalizeSource(source)} />;
}
