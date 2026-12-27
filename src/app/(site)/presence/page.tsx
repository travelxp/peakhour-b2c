import { PillarRoute } from "@/components/concept/pillar-route";
import { PRESENCE } from "@/content/pages/presence";
import { PRESENCE_CONCEPT } from "@/content/pages/pillar-concept";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("presence");

/** /presence: the concept artifact's pillar page (components/concept/pillar-page.tsx), with this page's claims in content/pages/presence.ts. */
export default function PresencePage() {
  return <PillarRoute pageId="presence" hub={PRESENCE} concept={PRESENCE_CONCEPT} />;
}
