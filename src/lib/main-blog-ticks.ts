import { isBlogChannel } from "@/lib/content-create-versions";
import type { MainBlogOverview } from "@/lib/api/main-blog";

/**
 * Whether the Repurpose sheet may pre-tick a blog channel the fit would tick (L-6). `null` means the choice could not be read.
 * No choice made: the fit decides, as before. A main blog: only its channel. A disconnected one, or unreadable with two blogs: none (the merchant picks).
 */
export function mayPreTickBlog(channel: string, offered: readonly string[], overview: MainBlogOverview | null | undefined, failed: boolean): boolean {
  if (failed) return offered.filter(isBlogChannel).length < 2;
  const main = overview?.mainBlog;
  if (!main) return true;
  return main.connected && main.channel === channel;
}

/**
 * Whether there may be two or more blogs although the integrations list cannot show it: it has one row per app, and only WordPress can be two sites. Any
 * status counts, a site that needs reconnecting included.
 */
export const mayHaveTwoBlogs = (rows: ReadonlyArray<{ provider: string; status?: string }>): boolean => rows.some((r) => r.provider === "wordpress" && !!r.status);
