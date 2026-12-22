"use client";

import { Suspense } from "react";
import { ChannelOverviewPage } from "@/components/content/channel-overview-page";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";

/** Threads (Content > Channels): the shared channel page. Replies, hide and delete are in Content, Comments (filtered to this channel); this page is the posts and their results. */
export default function ThreadsPage() {
  return (
    <>
      {/* Connect and Reconnect return here: say "Threads connected." and refresh the connection state. */}
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ChannelOverviewPage channel="threads" />
    </>
  );
}
