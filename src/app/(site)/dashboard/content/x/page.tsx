"use client";

import { Suspense } from "react";
import { ChannelOverviewPage } from "@/components/content/channel-overview-page";
import { XPostingCard } from "@/components/integrations/x-posting-card";
import { XOutsidePostsCard } from "@/components/integrations/x-outside-posts-card";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";

/**
 * X (Content > Channels): the shared channel page. Writing is Create's X version; mentions and replies are the X filter in Content, Comments.
 * The link price and the links switch stay here, in X's settings, with the billed read of the posts you make on X yourself.
 */
export default function XPage() {
  return (
    <>
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ChannelOverviewPage channel="x" settings={<><XPostingCard /><XOutsidePostsCard /></>} />
    </>
  );
}
