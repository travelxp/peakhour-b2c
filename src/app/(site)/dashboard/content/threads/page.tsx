import { Suspense } from "react";
import { ChannelPage } from "@/components/content/channel-page";
import { OAuthConnectResult } from "@/components/integrations/oauth-connect-result";
import { ThreadsHub } from "./_components/threads-hub";

export default function ThreadsHubPage() {
  return (
    <ChannelPage channel="threads" description="Your Threads profile and everything posted on it.">
      {/* Connect and Reconnect return here: say "Threads connected." and refresh the connection state. */}
      <Suspense fallback={null}>
        <OAuthConnectResult />
      </Suspense>
      <ThreadsHub />
    </ChannelPage>
  );
}
