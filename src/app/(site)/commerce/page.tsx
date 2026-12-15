import { PillarRoute } from "@/components/concept/pillar-route";
import { COMMERCE } from "@/content/pages/commerce";
import { COMMERCE_CONCEPT } from "@/content/pages/pillar-concept";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("commerce");

/** /commerce: the concept artifact's pillar page (components/concept/pillar-page.tsx), with this page's claims in content/pages/commerce.ts. */
export default function CommercePage() {
  return <PillarRoute pageId="commerce" hub={COMMERCE} concept={COMMERCE_CONCEPT} />;
}
