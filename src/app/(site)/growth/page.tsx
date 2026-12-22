import { PillarRoute } from "@/components/concept/pillar-route";
import { GROWTH } from "@/content/pages/growth";
import { GROWTH_CONCEPT } from "@/content/pages/pillar-concept";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("growth");

/** /growth: the concept artifact's pillar page (components/concept/pillar-page.tsx), with this page's claims in content/pages/growth.ts. */
export default function GrowthPage() {
  return <PillarRoute pageId="growth" hub={GROWTH} concept={GROWTH_CONCEPT} />;
}
