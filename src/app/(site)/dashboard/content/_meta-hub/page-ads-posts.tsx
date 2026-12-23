"use client";

import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { metaAdsApi, type MetaPagePost } from "@/lib/api/meta-ads";
import { metaAdsErrorMessage } from "@/lib/meta-ads-view";
import { useOptionalAuth } from "@/providers/auth-provider";

import { formatInBusinessZone } from "@/lib/zoned-format";
/** A post's date as a person reads it, or nothing when Facebook sent none (or one that is not a date). */
function postDate(iso: string | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : formatInBusinessZone(at, undefined, { day: "numeric", month: "short", year: "numeric" });
}

/**
 * The ads that have already run from this Facebook Page (carried over from the old Facebook Page card), on the Facebook channel page beside its posts.
 * ★Read through the api's Page route, which uses the Page's own token on the server and answers for the SAVED Page of the session's business only; so it is asked only
 * for the Page posts go to (`enabled`), never for another Page in the picker.
 */
export function PageAdsPosts({ pageId, enabled }: { pageId: string; enabled: boolean }) {
  // Optional: the hub's own tests render without a provider; a session always has a business.
  const businessId = useOptionalAuth()?.business?._id;
  const q = useQuery({
    queryKey: ["meta-ads-page-ads-posts", businessId ?? "none", pageId],
    enabled: enabled && !!businessId,
    retry: false,
    staleTime: 60_000,
    queryFn: () => metaAdsApi.listPageAdsPosts(pageId),
  });
  if (!enabled || !businessId) return null;
  return (
    <section aria-labelledby="meta-page-ads" className="flex flex-col gap-3" data-slot="page-ads-posts">
      <h2 id="meta-page-ads" className="font-display text-[0.9375rem] font-semibold">Ads from this Page</h2>
      <p className="text-xs text-muted-foreground">Posts that have run as ads from this Facebook Page.</p>
      {q.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : q.isError ? (
        <p role="status" className="text-sm text-muted-foreground">
          {metaAdsErrorMessage(q.error, "Couldn't read the ads from this Page just now.")}{" "}
          <button type="button" className="font-medium underline underline-offset-4" onClick={() => void q.refetch()}>Try again</button>
        </p>
      ) : q.data.posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No ads have run from this Page yet.</p>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {q.data.posts.map((post) => <AdPostRow key={post.id} post={post} />)}
        </ul>
      )}
      {q.data?.truncated ? <p className="text-xs text-muted-foreground">Showing the most recent ads only.</p> : null}
    </section>
  );
}

function AdPostRow({ post }: { post: MetaPagePost }) {
  const date = postDate(post.createdTime);
  // Only a web link is shown as one.
  const link = post.permalinkUrl?.startsWith("https://") ? post.permalinkUrl : null;
  return (
    <li className="flex items-start gap-3 p-3 text-sm" data-testid="page-ad-post-row">
      {post.pictureUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.pictureUrl} alt="" className="size-14 shrink-0 rounded object-cover" />
      ) : (
        <div className="size-14 shrink-0 rounded bg-muted" aria-hidden />
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="line-clamp-2">{post.message || "A post with no text."}</p>
        <p className="text-xs text-muted-foreground">
          {date}
          {date && link ? " · " : ""}
          {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">View on Facebook</a> : null}
        </p>
      </div>
    </li>
  );
}
