"use client";

/**
 * The publish settings of a WordPress article, and what came of a publish (P-1). Design approved 2026-12-26 ("Publish settings": before publishing, published with a gap,
 * older plugin): its words and controls, nothing more.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DrivePicker } from "@/components/composer";
import { MediaImage } from "@/components/shared/media-image";
import { scheduler } from "@/lib/scheduler/client";
import { ApiError } from "@/lib/api";
import { contentCreate } from "@/lib/api/content-create";
import { authorsFor, categoryLabel, MOVED_TEXT, movedHeading, notTakenLine, settingsChange, settingsFor, siteMoved, siteNameOf, SITE_UNREAD } from "@/lib/wp-publish";
import type { PageVersion } from "@/lib/content-create-versions";
import { OneVersionConfirm } from "./confirm-box";
import type { Session } from "./use-create-session";

/** "two things", as the drawing writes it. */
const IN_WORDS: Record<number, string> = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine" };

const field = "block h-9 w-full rounded-md border bg-background px-2 text-sm";

export function PublishSettings({ s, v, bestTime, problems }: { s: Session; v: PageVersion; bestTime: string | null; problems: string[] }) {
  const when = v.timeTouched ? "at" : "now";
  const q = s.wp;
  const o = q.data;
  const ready = o?.state === "ready" ? o : null;
  const value = ready ? settingsFor(v, ready) : null;
  const set = (patch: Parameters<Session["setVersionSettings"]>[1]) => ready && s.setVersionSettings(v.platform, settingsChange(v.blog?.publish, patch, ready.connectionId));
  const id = (name: string) => `wp-${name}`;
  const image = v.mediaUrls[0];
  const busy = s.busy !== "idle" || s.viewerNote !== null;
  const code = q.error instanceof ApiError ? q.error.code : null;
  const blocked = code === "AMBIGUOUS_CONNECTION" || code === "MAIN_BLOG_DISCONNECTED" ? (problems.at(-1) ?? null) : null;
  // the saved category or author was chosen on another site: said above the fields, and seeing it here is what lets the page's Schedule and Publish now go
  const moved = !!o && siteMoved(v.blog?.publish, o.connectionId);
  const { seeSite, showSite } = s;
  // what is on screen here is what a press elsewhere on the page may send
  useEffect(() => {
    if (o) showSite(o);
  }, [o, showSite]);
  useEffect(() => {
    if (moved) seeSite(v.platform);
  }, [moved, v.platform, seeSite]);
  const host = o ? o.siteUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "") : "";

  return (
    <div className="space-y-4 border-t pt-3">
      <p className="text-sm text-muted-foreground">Goes to {(o && siteNameOf(o)) || "your site"} on WordPress</p>
      {q.isFetching && (!o || q.isError) && <p role="status" className="text-sm text-muted-foreground">Reading your site&rsquo;s settings.</p>}
      {/* two sites and none picked is not a failed read: trying again never helps */}
      {q.isError && !q.isFetching && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint">
          {blocked ? <span>{blocked}</span> : (
            <>
              <span>{SITE_UNREAD}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>
            </>
          )}
        </div>
      )}
      {moved && (
        <p role="status" className="rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <strong className="block font-semibold">{movedHeading(siteNameOf(o))}</strong>
          {/* an older plugin's screen has no author or category to check */}
          {ready && MOVED_TEXT}
        </p>
      )}
      {o?.state === "old_plugin" && (
        <p role="status" className="rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <strong className="block font-semibold">Update the Peakhour.ai plugin to use these settings</strong>
          This site has an older version. The article can still be published with its title and text.
        </p>
      )}
      {image && <MediaImage src={image} alt={`Main image: ${value?.imageAlt ?? v.blog?.title ?? ""}`} width={640} height={360} className="aspect-video w-full rounded-md border object-cover" />}
      {value && ready && (
        <div className="space-y-3">
          {/* a main image is a picture: the rules of a page photo, not of a post (which takes video) */}
          <DrivePicker trigger={<Button type="button" size="sm" variant="outline">Change the image</Button>} destination={{ kind: "page", use: "photo" }} single attached={0} addLabel="Change the image" onSelect={(assets) => assets[0] && s.setVersionMedia(v.platform, [assets[0].url])} />
          <label className="block space-y-1 text-sm font-medium">
            Image description
            <input className={field} value={value.imageAlt} maxLength={300} onChange={(e) => set({ imageAlt: e.target.value })} />
          </label>
        </div>
      )}
      {o?.state !== "old_plugin" && !q.isPending && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {value && (
              <label className="block space-y-1 text-sm font-medium">
              Publish as
              <select className={field} value={value.postType} onChange={(e) => set({ postType: e.target.value as "post" | "page" })}>
                <option value="post">Post</option>
                <option value="page">Page</option>
              </select>
            </label>
            )}
            <label className="block space-y-1 text-sm font-medium">
              When
              <select className={field} value={when} onChange={(e) => s.setWhen(v.platform, e.target.value === "at")}>
                <option value="now">Now</option>
                <option value="at">Choose a date and time</option>
              </select>
            </label>
            {value && ready && value.postType === "post" && (
              <div className="space-y-1">
              <label className="block space-y-1 text-sm font-medium">
                Category
                <select
                  className={field}
                  value={value.categoryId ?? ""}
                  onChange={(e) => {
                    const c = ready.categories.find((x) => x.id === Number(e.target.value));
                    if (c) set({ categoryId: c.id, category: c.name });
                  }}
                >
                  {/* a saved category the site no longer lists stays visible, so it is not swapped unseen */}
                  {value.categoryId === undefined && <option value="">{value.category}</option>}
                  {value.categoryId !== undefined && !ready.categories.some((c) => c.id === value.categoryId) && <option value={value.categoryId}>{value.category}</option>}
                  {ready.categories.map((c) => <option key={c.id} value={c.id}>{categoryLabel(c)}</option>)}
                </select>
              </label>
              {ready.categoriesCut && <p className="text-xs text-muted-foreground">Showing the first 200 categories</p>}
              </div>
            )}
            {value && ready && (
            <div className="space-y-1">
            <label className="block space-y-1 text-sm font-medium">
              Author
              <select
                className={field}
                value={value.authorId ?? ""}
                onChange={(e) => {
                  const a = ready.authors.find((x) => x.id === Number(e.target.value));
                  if (a) set({ authorId: a.id, authorName: a.name });
                }}
              >
                {value.authorId === undefined && <option value="">{value.authorName}</option>}
                {/* someone the site no longer lists stays visible, like a missing category */}
                {value.authorId !== undefined && !authorsFor(ready, value.postType).some((a) => a.id === value.authorId) && <option value={value.authorId}>{value.authorName}</option>}
                {authorsFor(ready, value.postType).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            {ready.authorsCut && <p className="text-xs text-muted-foreground">Showing the first 100 authors</p>}
            </div>
            )}
          </div>
          {when === "at" && (
            <div className="space-y-1">
              <label htmlFor={id("time")} className="text-sm font-medium">Goes out <span className="font-normal text-muted-foreground">· {s.zone.name}</span></label>
              <input id={id("time")} type="datetime-local" value={v.time} onChange={(e) => s.setTime(v.platform, e.target.value)} className={`${field} max-w-64`} />
              {bestTime && <p className="text-xs text-muted-foreground">{bestTime}</p>}
            </div>
          )}
        </div>
      )}
      {value && ready && (
        <div className="space-y-3">
          <label className="block space-y-1 text-sm font-medium">
            Address
            <span className="flex flex-wrap items-center gap-1">
              <span className="min-w-0 break-all font-normal text-muted-foreground">{host}/</span>
              <input className="h-9 min-w-48 flex-1 rounded-md border bg-background px-2 text-sm" value={value.slug} maxLength={200} onChange={(e) => set({ slug: e.target.value })} />
            </span>
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Title in Google
            <input className={field} value={value.seoTitle} maxLength={200} onChange={(e) => set({ seoTitle: e.target.value })} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Description in Google
            <input className={field} value={value.metaDescription} maxLength={500} onChange={(e) => set({ metaDescription: e.target.value })} />
          </label>
          {ready.seoPlugin && <p className="text-xs text-muted-foreground">The Google title and description go to {ready.seoPlugin}, which this site uses.</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <OneVersionConfirm s={s} v={v} primary kind={o?.state !== "old_plugin" && when === "at" ? "sch" : "pub"} label="Publish" disabled={q.isPending || problems.length > 0} />
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void s.saveDraft()}>Save for later</Button>
      </div>
    </div>
  );
}

/** A published WordPress article: when, what the site did not take, and the two ways to it. */
export function PublishedArticle({ s, v }: { s: Session; v: PageVersion }) {
  const itemId = v.scheduledItemId;
  const q = useQuery({ queryKey: ["wp-published-item", itemId], enabled: !!itemId, retry: false, queryFn: () => scheduler.getItem(itemId!) });
  // the site of the item's OWN connection, which is not always the one an article would go to today
  const of = q.data?.item.connectionId;
  const current = s.wp.data?.connectionId === of ? s.wp.data : undefined;
  const other = useQuery({ queryKey: ["wp-publish-options", "of", of], enabled: !!of && !current && !s.wp.isPending, retry: false, queryFn: () => contentCreate.wordpressOptions(of) });
  const read = current ?? other.data;
  const site = read?.state === "ready" ? read.siteName : "";
  if (!itemId) return null;
  if (q.isPending) return <p role="status" className="text-sm text-muted-foreground">Reading what was published.</p>;
  if (q.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive-on-tint">
        <span>Could not read what was published.</span>
        <Button type="button" size="sm" variant="outline" onClick={() => void q.refetch()}>Try again</Button>
      </div>
    );
  }
  const item = q.data.item;
  const gaps = item.notTaken ?? [];
  const said = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: s.zone.id }).format(new Date(item.publishedAt!));
  const at = item.publishedAt ? `${said({ dateStyle: "long" })}, ${said({ timeStyle: "short" })}` : null;

  // the publisher's link is `/?p=ID` (`?page_id=ID` for a page), which names the post for the editor too
  const edit = item.externalUrl?.match(/^(.*?)\/?\?(?:p|page_id)=(\d+)$/);
  return (
    <div className="space-y-3">
      {at && <p className="text-sm text-muted-foreground">Published{site ? ` on ${site}` : ""}, {at}</p>}
      {gaps.length > 0 && (
        <div role="status" className="rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <strong className="block font-semibold">Published, but {gaps.length === 1 ? "one thing was" : `${IN_WORDS[gaps.length] ?? gaps.length} things were`} not set</strong>
          {gaps.map((g, i) => <p key={i}>{notTakenLine(g)}</p>)}
        </div>
      )}
      {item.externalUrl && (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm"><a href={item.externalUrl} target="_blank" rel="noreferrer">View the article</a></Button>
          {edit && <Button asChild size="sm" variant="outline"><a href={`${edit[1]}/wp-admin/post.php?post=${edit[2]}&action=edit`} target="_blank" rel="noreferrer">Edit in WordPress</a></Button>}
        </div>
      )}
    </div>
  );
}
