import { KitRelated } from "@/components/concept/kit";
import type { LinkItem } from "./content-types";

/**
 * Two to six related links, each with an anchor that says what is behind it ("WhatsApp COD confirmation for
 * Shopify", never "click here" or "learn more"), and a line of why. Plain anchors in the server HTML. More than six is cut.
 */
export function ContextualLinks({ links }: { links: LinkItem[] }) {
  return <KitRelated links={links} />;
}
