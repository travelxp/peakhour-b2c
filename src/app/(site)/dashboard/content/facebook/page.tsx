"use client";

import { ChannelPage } from "@/components/content/channel-page";
import { MetaHub } from "../_meta-hub/meta-hub";

/** Replies, hide, unhide and delete all live in Content, Comments (filtered to this channel). */
export default function FacebookHubPage() {
  return (
    <ChannelPage channel="facebook" description="See how your Facebook Page is doing and everything posted on it.">
      <MetaHub channel="facebook" />
    </ChannelPage>
  );
}
