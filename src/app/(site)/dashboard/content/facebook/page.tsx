"use client";

import { ChannelPage } from "@/components/content/channel-page";
import { CommentsWorkspace } from "@/components/meta-comments/comments-workspace";
import { MetaHub } from "../_meta-hub/meta-hub";

/** Replies live in Content, Comments. Hiding and deleting a comment has no home there yet, so it stays here as its own section. */
const SECTIONS = [
  { key: "posts", label: "Posts" },
  { key: "moderate", label: "Hide or delete comments" },
] as const;

export default function FacebookHubPage() {
  return (
    <ChannelPage channel="facebook" description="See how your Facebook Page is doing and everything posted on it." sections={SECTIONS}>
      {(section) => (section === "moderate" ? <CommentsWorkspace platform="facebook" /> : <MetaHub channel="facebook" />)}
    </ChannelPage>
  );
}
