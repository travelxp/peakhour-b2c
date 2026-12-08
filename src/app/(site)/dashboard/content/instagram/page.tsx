"use client";

import dynamic from "next/dynamic";
import { ChannelPage } from "@/components/content/channel-page";
import { MetaHub } from "../_meta-hub/meta-hub";

// Moderation is a second section, so its workspace loads only when that section opens.
const CommentsWorkspace = dynamic(
  () => import("@/components/meta-comments/comments-workspace").then((m) => m.CommentsWorkspace),
  { ssr: false },
);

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
