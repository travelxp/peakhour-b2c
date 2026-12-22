"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { commentsApi } from "@/lib/api/comments";
import { channelName } from "@/lib/channel-catalogue";

/**
 * A Leads item (or Support item) made from a public comment links back to that comment, with where the comment stands: ONE item, not a copy. The comment's words are not shown here
 * (the api never gives them); Content > Comments shows them while the app still has them. Renders nothing for an item that was not made from a comment, and while it loads or fails
 * (the item is complete without this line).
 */
export function CommentLink({ itemId }: { itemId: string }) {
  const q = useQuery({ queryKey: ["comment-by-item", itemId], queryFn: () => commentsApi.byItem([itemId]), staleTime: 30_000, retry: false });
  const link = q.data?.links.find((l) => l.inboxId === itemId);
  if (!link) return null;
  const answered = link.state === "answered" || link.state === "done";
  const href = `/dashboard/content/comments?tab=${answered ? "ans" : "need"}&channel=${link.channel}&item=${encodeURIComponent(`${link.channel}:${link.commentKey}`)}`;
  return (
    <span data-slot="comment-link" className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
      <span>From a comment on {channelName(link.channel)} · {answered ? (link.state === "done" ? "marked done" : "answered") : "waiting for a reply"}</span>
      <Link className="underline" href={href}>Open the comment</Link>
    </span>
  );
}
