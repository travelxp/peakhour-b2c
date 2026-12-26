/**
 * The WordPress publish settings (P-1, design approved 2026-12-26). ★WHAT THE SCREEN SHOWS IS WHAT IS SENT: Peakhour fills every field, the merchant's changes are kept on
 * the version (`blog.publish`), and the two are merged here for both.
 */
import type { ArticleSettings } from "@/lib/api/content-create";

export type WpPublishOptions =
  | { state: "old_plugin"; connectionId: string; siteUrl: string }
  | {
      state: "ready";
      /** The site these lists were read from: the article is published through it. */
      connectionId: string;
      siteUrl: string;
      siteName: string;
      /** The SEO plugin that takes the Google title and description; "" is Peakhour.ai itself. */
      seoPlugin: string;
      categories: Array<{ id: number; name: string; parent: string }>;
      categoriesCut: boolean;
      defaultCategory: string;
      authors: Array<{ id: number; name: string; canPages: boolean }>;
      authorsCut: boolean;
      defaultAuthorId: number;
    };

export const SITE_READING = "Reading your site\u2019s settings.";
export const SITE_UNREAD = "Your site\u2019s settings could not be read.";
/** The main blog's words (L-6, approved for the Console's main blog screens). */
export const MAIN_BLOG_LOST = "Peakhour cannot publish to your main blog right now. Reconnect it, or choose another.";
export const twoBlogs = (business: string | null | undefined): string => `${business || "This business"} has two blogs. Change the main blog in Connected accounts.`;

export function authorsFor(options: Extract<WpPublishOptions, { state: "ready" }>, postType: "post" | "page") {
  return postType === "page" ? options.authors.filter((a) => a.canPages) : options.authors;
}

/** A category with its parent, so two of one name can be told apart. */
export const categoryLabel = (c: { name: string; parent: string }): string => (c.parent ? `${c.parent} / ${c.name}` : c.name);

/**
 * ★Category and author ids belong to one site. Chosen on another one (the main blog changed, or the site was connected again), neither they nor their names are carried
 * over: the screen shows this site's defaults, and those are what is sent.
 */
function forSite(mine: ArticleSettings, connectionId: string): ArticleSettings {
  if (mine.connectionId === connectionId) return mine;
  const kept = { ...mine };
  delete kept.category;
  delete kept.categoryId;
  delete kept.authorId;
  delete kept.authorName;
  delete kept.connectionId;
  return kept;
}

/** What belongs to one site. */
const SITE_KEYS = ["category", "categoryId", "authorId", "authorName"] as const;

/** Whether the merchant chose a category or an author: such an article waits for the site to be read before it can go out. */
export const hasSiteChoice = (publish: ArticleSettings | undefined): boolean => !!publish && SITE_KEYS.some((k) => publish[k] !== undefined);

/** The saved category or author belongs to another site than the one the article would go to (approved message "This article now goes to ..."). */
export const siteMoved = (publish: ArticleSettings | undefined, connectionId: string): boolean => hasSiteChoice(publish) && publish!.connectionId !== connectionId;

/** A site's address as a merchant reads it. */
export const hostOf = (siteUrl: string): string => siteUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "");
/** The site's name as the options say it; an older plugin's answer has only its address. */
export const siteNameOf = (o: WpPublishOptions): string => (o.state === "ready" ? o.siteName : hostOf(o.siteUrl));

/** A send that may already be on the other site, in each state its calendar entry can be read in. */
export const publishedElsewhere = (old: string): string => `This article was already published on ${old}. Nothing new was posted on WordPress.`;
export const mayBeGoing = (old: string): string => `This article may still be going out to ${old}. Check it in Calendar before you publish it again.`;
export const stillScheduled = (old: string, now: string): string => `This article is still scheduled for ${old}. Cancel it in Calendar to publish it on ${now}. Nothing was posted on WordPress.`;
export const ENTRY_UNREAD = "We couldn\u2019t check whether this article already went out. Check it in Calendar, then try again.";

/** How long the site's settings are waited for before it is called a failed read (with its retry). */
export const SITE_READ_LIMIT_MS = 20_000;
export function within<T>(read: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("The site took too long to answer.")), ms);
    read.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

export const movedHeading = (siteName: string): string => `This article now goes to ${siteName || "your site"}`;
export const MOVED_TEXT = "Check the author and category, because your earlier choices were for another site.";

/** The settings with the choice now on screen in place of the other site's: written only once the merchant has seen the message and saves or publishes. */
export function adoptSite(v: Parameters<typeof settingsFor>[0], options: Extract<WpPublishOptions, { state: "ready" }>): ArticleSettings {
  const shown = settingsFor(v, options);
  return { ...v.blog?.publish, connectionId: options.connectionId, category: shown.category, categoryId: shown.categoryId, authorId: shown.authorId, authorName: shown.authorName };
}

/**
 * What one change on the screen saves. ★A choice made on another site is never erased by editing something else: only a new category or author replaces it (and then the
 * other one with it, because its id means nothing here).
 */
export function settingsChange(saved: ArticleSettings | undefined, patch: ArticleSettings, connectionId: string): ArticleSettings {
  if (!SITE_KEYS.some((k) => k in patch)) return patch;
  const elsewhere = saved?.connectionId !== connectionId;
  return { ...(elsewhere ? { category: undefined, categoryId: undefined, authorId: undefined, authorName: undefined } : {}), ...patch, connectionId };
}

/** An address from a title: the site's own rule in short (letters and numbers of any script, hyphens between). */
export const slugOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/** The first words of the article, ending on a whole word. */
function summaryOf(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  if (one.length <= 155) return one;
  const cut = one.slice(0, 155);
  return cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : 155);
}

/** Every field as the screen shows it: what Peakhour fills in, under what the merchant changed. */
export function settingsFor(v: { text: string; blog: { title: string; publish?: ArticleSettings } | null }, options: Extract<WpPublishOptions, { state: "ready" }>): Required<Omit<ArticleSettings, "authorId" | "categoryId" | "connectionId">> & { authorId?: number; categoryId?: number } {
  const title = v.blog?.title.trim() ?? "";
  const mine = forSite(v.blog?.publish ?? {}, options.connectionId);
  // a page takes only someone who can write pages
  const can = authorsFor(options, mine.postType ?? "post");
  const chosen = options.authors.find((a) => a.id === mine.authorId);
  // ★someone the site no longer lists stays as chosen, on screen and in what is sent (the site says what it did with it); one who cannot write pages gives way to one who can, shown
  const gone = mine.authorId !== undefined && !chosen;
  const author = gone ? { id: mine.authorId!, name: mine.authorName ?? "" } : (can.find((a) => a.id === mine.authorId) ?? can.find((a) => a.id === options.defaultAuthorId) ?? can[0]);
  const wanted = mine.category ?? options.defaultCategory;
  // by id when one was chosen: two categories can share a name under different parents
  const category = options.categories.find((c) => (mine.categoryId ? c.id === mine.categoryId : c.name === wanted));
  return {
    postType: "post",
    category: options.defaultCategory,
    slug: slugOf(title),
    seoTitle: title,
    metaDescription: summaryOf(v.text),
    imageAlt: title,
    ...mine,
    ...(category ? { categoryId: category.id, category: category.name } : {}),
    authorId: author?.id,
    authorName: author?.name ?? "",
  };
}

/**
 * The extra `channelOptions` of a WordPress article. With an older plugin, nothing: the article goes with its title and text. While the site's options are not read, only what
 * the merchant chose and saved, without the ids: which site it will reach is not known, and a name is matched there or reported.
 */
export function wpChannelOptions(v: { text: string; blog: { title: string; publish?: ArticleSettings } | null }, options: WpPublishOptions | undefined): Record<string, unknown> {
  if (options?.state === "old_plugin") return {};
  const s: ArticleSettings = options ? settingsFor(v, options) : { ...(v.blog?.publish ?? {}), categoryId: undefined, authorId: undefined };
  const page = s.postType === "page";
  const out: Record<string, unknown> = {
    postType: s.postType,
    // a page has no category
    category: page ? undefined : s.category,
    categoryId: page ? undefined : s.categoryId,
    authorId: s.authorId,
    authorName: s.authorName,
    slug: s.slug,
    seoTitle: s.seoTitle,
    metaDescription: s.metaDescription,
    featuredImageAlt: s.imageAlt,
  };
  return Object.fromEntries(Object.entries(out).filter(([, x]) => x !== undefined && x !== ""));
}

/** One line of "Published, but ... not set", in the drawn words. */
export function notTakenLine(x: { part: string; reason: string; wanted?: string; used?: string }): string {
  if (x.part === "author" && x.wanted) return `Author: ${x.wanted} has no account on the site, so it shows as ${x.used || "another author"}.`;
  if (x.part === "categories" && x.wanted) return `Category: ${x.wanted} does not exist on the site, so it is in ${x.used || "the default category"}.`;
  const name = PART_NAMES[x.part] ?? x.part;
  return `${name}: ${REASONS[x.reason] ?? "the site did not take it."}`;
}

const PART_NAMES: Record<string, string> = {
  author: "Author",
  categories: "Category",
  tags: "Tags",
  featured_image: "Main image",
  slug: "Address",
  seo_title: "Title in Google",
  meta_description: "Description in Google",
  date: "Date",
  type: "Publish as",
};
const REASONS: Record<string, string> = {
  plugin_too_old: "the site's Peakhour.ai plugin is too old to set it.",
  seo_plugin: "the site's SEO plugin did not take it.",
  image_failed: "the site could not save it.",
  slug_taken: "another page has it, so the site changed it.",
  no_such_author: "there is no such account on the site.",
  not_for_pages: "a page does not have one.",
  already_live: "the post is already live.",
};
