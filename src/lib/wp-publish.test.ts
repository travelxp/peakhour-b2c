import { describe, it, expect } from "vitest";
import { notTakenLine, settingsChange, settingsFor, slugOf, wpChannelOptions, type WpPublishOptions } from "./wp-publish";
import { blogChannelEntry } from "./content-create-versions";

const SITE = "a".repeat(24);
const ready: Extract<WpPublishOptions, { state: "ready" }> = { state: "ready", connectionId: SITE, siteUrl: "https://j.example.com", siteName: "Journal", seoPlugin: "Yoast SEO", categories: [{ id: 3, name: "Home care", parent: "" }, { id: 5, name: "News", parent: "Shop" }, { id: 9, name: "News", parent: "" }], categoriesCut: false, authorsCut: false, defaultCategory: "Home care", authors: [{ id: 1, name: "Site admin", canPages: true }, { id: 7, name: "Meera", canPages: false }], defaultAuthorId: 1 };
/** Saved on the site the screen reads, unless a test says otherwise. */
const v = (saved?: Record<string, unknown>, publish = saved ? { connectionId: SITE, ...saved } : undefined) => ({ platform: "wordpress", text: "Clean brass gently.", blog: { title: "Brass lamps: care", html: "<p>Clean brass gently.</p>", htmlFor: "Clean brass gently.", ...(publish ? { publish } : {}) }, mediaUrls: ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"] });

describe("WordPress publish settings", () => {
  it("fills every field, and keeps what the merchant changed", () => {
    expect(settingsFor(v(), ready)).toEqual({ postType: "post", category: "Home care", categoryId: 3, authorId: 1, authorName: "Site admin", slug: "brass-lamps-care", seoTitle: "Brass lamps: care", metaDescription: "Clean brass gently.", imageAlt: "Brass lamps: care" });
    expect(settingsFor(v({ authorId: 7, slug: "x" }), ready)).toMatchObject({ authorId: 7, authorName: "Meera", slug: "x" });
    expect(slugOf("पीतल के दीये!")).toBe("पीतल-के-दीये");
  });

  it("sends what the screen shows, with the one image", () => {
    const [c] = blogChannelEntry(v(), ready);
    expect(c!.payload.mediaUrls).toEqual(["https://cdn.example.com/a.jpg"]);
    expect(c!.payload.channelOptions).toMatchObject({ category: "Home care", authorId: 1, slug: "brass-lamps-care", seoTitle: "Brass lamps: care", featuredImageAlt: "Brass lamps: care", postType: "post" });
  });

  it("an older plugin gets the title and text alone", () => {
    const [c] = blogChannelEntry(v({ slug: "x" }), { state: "old_plugin", connectionId: SITE, siteUrl: "" });
    expect(c!.payload).not.toHaveProperty("mediaUrls");
    expect(Object.keys(c!.payload.channelOptions!)).toEqual(["title", "contentHtml"]);
  });

  it("with the site unread, only what the merchant chose goes; a page has no category; a Shopify blog has no settings", () => {
    expect(wpChannelOptions(v({ slug: "x" }), undefined)).toEqual({ slug: "x" });
    expect(wpChannelOptions(v({ postType: "page", category: "News" }), ready)).not.toHaveProperty("category");
    expect(Object.keys(blogChannelEntry({ ...v({ slug: "x" }), platform: "shopify" }, ready)[0]!.payload)).toEqual(["text", "channelOptions"]);
  });

  it("goes by the category's id, and offers a page only those who write pages", () => {
    expect(wpChannelOptions(v({ category: "News", categoryId: 9 }), ready)).toMatchObject({ category: "News", categoryId: 9 });
    expect(wpChannelOptions(v({ authorId: 7 }), ready)).toMatchObject({ authorId: 7, authorName: "Meera" });
    expect(wpChannelOptions(v({ postType: "page" }), ready)).not.toHaveProperty("categoryId");
  });

  it("never carries one site's category or author to another, and names the site it publishes through", () => {
    const there = { connectionId: "b".repeat(24), category: "News", categoryId: 9, authorId: 7, authorName: "Meera", slug: "kept" };
    expect(settingsFor(v(undefined, there), ready)).toMatchObject({ category: "Home care", categoryId: 3, authorId: 1, authorName: "Site admin", slug: "kept" });
    const [c] = blogChannelEntry(v(undefined, there), ready);
    expect(c).toMatchObject({ connectionId: SITE, payload: { channelOptions: { categoryId: 3, authorId: 1 } } });
    // editing something else never erases the other site's choice; choosing here replaces both
    expect(settingsChange(there, { slug: "new" }, SITE)).toEqual({ slug: "new" });
    expect(settingsChange(there, { categoryId: 3 }, SITE)).toEqual({ connectionId: SITE, categoryId: 3, category: undefined, authorId: undefined, authorName: undefined });
    expect(settingsChange({ connectionId: SITE, authorId: 7 }, { categoryId: 3 }, SITE)).toEqual({ connectionId: SITE, categoryId: 3 });
  });

  it("with the site unread, sends names and no ids, and names no site", () => {
    const saved = v({ category: "News", categoryId: 9, authorId: 7, authorName: "Meera" });
    expect(wpChannelOptions(saved, undefined)).toEqual({ category: "News", authorName: "Meera" });
    expect(blogChannelEntry(saved)[0]).not.toHaveProperty("connectionId");
  });

  it("keeps an author the site no longer lists, and gives a page someone who can write one", () => {
    expect(wpChannelOptions(v({ authorId: 99, authorName: "Asha" }), ready)).toMatchObject({ authorId: 99, authorName: "Asha" });
    expect(wpChannelOptions(v({ postType: "page", authorId: 7 }), ready)).toMatchObject({ authorId: 1, authorName: "Site admin" });
  });

  it("words what was not set", () => {
    expect(notTakenLine({ part: "author", reason: "no_such_author", wanted: "Meera Shah", used: "admin" })).toBe("Author: Meera Shah has no account on the site, so it shows as admin.");
    expect(notTakenLine({ part: "categories", reason: "no_such_category", wanted: "Lamp care", used: "Home care" })).toBe("Category: Lamp care does not exist on the site, so it is in Home care.");
    expect(notTakenLine({ part: "slug", reason: "slug_taken" })).toBe("Address: the site did not take it.");
  });
});
