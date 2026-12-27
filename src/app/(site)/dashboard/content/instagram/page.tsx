"use client";

import { Suspense } from "react";
import { ChannelOverviewPage } from "@/components/content/channel-overview-page";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";

/** Instagram (Content > Channels): the shared channel page. Replies, hide and delete are in Content, Comments (filtered to this channel). */
export default function InstagramPage() {
  return (
    <>
      {/* Connect and Reconnect return here: say "Instagram connected." and refresh the connection state. */}
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ChannelOverviewPage channel="instagram" />
    </>
  );
}
