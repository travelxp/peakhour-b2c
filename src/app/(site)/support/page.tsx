import { PillarRoute } from "@/components/concept/pillar-route";
import { SUPPORT } from "@/content/pages/support";
import { SUPPORT_CONCEPT } from "@/content/pages/pillar-concept";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("support");

/** /support: the concept artifact's pillar page (components/concept/pillar-page.tsx), with this page's claims in content/pages/support.ts. */
export default function SupportPage() {
  return <PillarRoute pageId="support" hub={SUPPORT} concept={SUPPORT_CONCEPT} />;
}
