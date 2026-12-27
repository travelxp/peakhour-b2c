"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/hooks/use-locale";
import { useTikTokInsights } from "@/hooks/use-tiktok-content";
import { ApiError } from "@/lib/api";
import { reconnectHref } from "@/lib/integrations-connect";
import { TIKTOK_PATH, TIKTOK_PROVIDER } from "@/lib/tiktok-content-view";
import type { TikTokInsights as Insights } from "@/lib/api/tiktok-content";

/**
 * The TikTok account's numbers on Results, read live from TikTok: followers, likes, videos, and each recent video's views, likes, comments and
 * shares. A connection made before Peakhour asked for these permissions is asked to reconnect, never shown zeros.
 */
export function TikTokInsights() {
  const q = useTikTokInsights(true);
  const { formatNumber, formatDate, formatDateTime } = useLocale();
  const reconnect = reconnectHref(TIKTOK_PATH, TIKTOK_PROVIDER);

  if (q.isLoading) {
    return <Skeleton className="h-24 w-full" data-testid="tiktok-insights-loading" />;
  }
  if (q.isError) {
    const code = q.error instanceof ApiError ? q.error.code : "";
    if (code === "NOT_CONNECTED") return null;
    if (code === "NEEDS_REAUTH") return <ReconnectCard href={reconnect} />;
    return (
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <p className="text-sm text-muted-foreground">We could not load your TikTok numbers just now.</p>
          <Button size="sm" variant="outline" onClick={() => void q.refetch()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }
  const data = q.data as Insights | undefined;
  if (!data) return null;
  if (data.missingScopes.length > 0) return <ReconnectCard href={reconnect} />;

  const n = (v: number | undefined) => (v === undefined ? "–" : formatNumber(v));
  const account = data.account ?? {};
  const tiles: Array<[string, number | undefined]> = [
    ["Followers", account.followerCount],
    ["Following", account.followingCount],
    ["Likes", account.likesCount],
    ["Videos", account.videoCount],
  ];

  return (
    <div className="space-y-3" data-testid="tiktok-insights">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {account.username ? `@${account.username} · ` : ""}
          {data.readAt ? `From TikTok, ${formatDateTime(data.readAt)}` : "From TikTok"}
        </p>
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => void q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={`size-3.5 ${q.isFetching ? "animate-spin" : ""}`} aria-hidden />
          Refresh
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([label, value]) => (
          <Card key={label}>
            <CardContent className="py-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums" data-testid={`tiktok-stat-${label.toLowerCase()}`}>
                {n(value)}
              </dd>
            </CardContent>
          </Card>
        ))}
      </dl>
      {data.videos.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="tiktok-videos-empty">
          TikTok has not listed any videos for this account yet. TikTok shares a video&apos;s views and likes only for the videos it lists, and a
          post set to Only me may not be listed.
        </p>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm" aria-label="TikTok videos">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Video</th>
                  <th className="px-3 py-2 text-right font-medium">Views</th>
                  <th className="px-3 py-2 text-right font-medium">Likes</th>
                  <th className="px-3 py-2 text-right font-medium">Comments</th>
                  <th className="px-3 py-2 text-right font-medium">Shares</th>
                </tr>
              </thead>
              <tbody>
                {data.videos.map((v) => (
                  <tr key={v.id} className="border-b last:border-0" data-testid="tiktok-video-row">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-3">
                        {v.coverImageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- TikTok's signed CDN URL, not a static asset
                          <img src={v.coverImageUrl} alt="" className="h-12 w-9 shrink-0 rounded object-cover" />
                        ) : null}
                        <div className="min-w-0">
                          <p className="line-clamp-1 font-medium">{v.title || "Untitled video"}</p>
                          <p className="text-xs text-muted-foreground">
                            {v.createTime ? formatDate(new Date(v.createTime * 1000)) : ""}
                            {v.shareUrl ? (
                              <>
                                {v.createTime ? " · " : ""}
                                <a href={v.shareUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                                  View on TikTok
                                </a>
                              </>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(v.viewCount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(v.likeCount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(v.commentCount)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{n(v.shareCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ReconnectCard({ href }: { href: string }) {
  return (
    <Card data-testid="tiktok-insights-reconnect">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div>
          <p className="text-sm font-medium">Reconnect TikTok to see your numbers</p>
          <p className="text-sm text-muted-foreground">
            Peakhour now reads your followers, likes and each video&apos;s views from TikTok. TikTok asks you to allow this once.
          </p>
        </div>
        <Button asChild size="sm">
          <a href={href}>Reconnect TikTok</a>
        </Button>
      </CardContent>
    </Card>
  );
}
