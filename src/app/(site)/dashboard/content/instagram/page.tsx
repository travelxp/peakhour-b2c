"use client";

import { ChannelPage } from "@/components/content/channel-page";
import { CommentsWorkspace } from "@/components/meta-comments/comments-workspace";
import { MetaHub } from "../_meta-hub/meta-hub";

/** Replies live in Content, Comments. Hiding and deleting a comment has no home there yet, so it stays here as its own section. */
const SECTIONS = [
  { key: "posts", label: "Posts" },
  { key: "moderate", label: "Hide or delete comments" },
] as const;

export default function InstagramHubPage() {
  return (
    <ChannelPage channel="instagram" description="See how your Instagram account is doing and everything posted on it." sections={SECTIONS}>
      {(section) => (section === "moderate" ? <CommentsWorkspace platform="instagram" /> : <MetaHub channel="instagram" />)}
    </ChannelPage>
  );
}
