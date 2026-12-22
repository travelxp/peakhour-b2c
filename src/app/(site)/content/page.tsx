import { PillarRoute } from "@/components/concept/pillar-route";
import { CONTENT } from "@/content/pages/content";
import { CONTENT_CONCEPT } from "@/content/pages/pillar-concept";
import { pageMeta } from "@/lib/seo/metadata";

export const metadata = pageMeta("content");

/** /content: the concept artifact's pillar page (components/concept/pillar-page.tsx), with this page's claims in content/pages/content.ts. */
export default function ContentPage() {
  return <PillarRoute pageId="content" hub={CONTENT} concept={CONTENT_CONCEPT} />;
}
