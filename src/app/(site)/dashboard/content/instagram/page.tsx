"use client";

import { ChannelPage } from "@/components/content/channel-page";
import { MetaHub } from "../_meta-hub/meta-hub";

/** Replies, hide, unhide and delete all live in Content, Comments (filtered to this channel). */
export default function InstagramHubPage() {
  return (
    <ChannelPage channel="instagram" description="See how your Instagram account is doing and everything posted on it.">
      <MetaHub channel="instagram" />
    </ChannelPage>
  );
}
