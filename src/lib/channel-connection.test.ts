import { describe, expect, it } from "vitest";
import { CHANNEL_KEYS, CONNECTION_WORDS, channelConnection, channelConnections, postableChannels, type IntegrationsList } from "./channel-connection";
import { metaComposeTargets } from "./meta-compose";
import { studioConnectedChannels } from "./studio-publish";
import { freshChannelOptions } from "./fresh-recurring";
import { connectedProviders } from "./channels-nav";
import { flattenMetaIntegration } from "./integrations-meta";
import { needsPageChoice, rowStatus } from "./integrations-row";

/**
 * One Meta login carries Facebook Pages and Instagram. Every page reads "is it connected" through the same helper, so the report that started it (Instagram and
 * Facebook "Not added" on Create while Connected accounts showed both connected) cannot happen: the same list gives the same answer on every page.
 */
const meta = (extra: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => ({
  provider: "facebook",
  connected: true,
  status: "active",
  account: { extra: { pages: [{ pageId: "p1", pageName: "Table Story", instagramAccountId: "ig1", instagramUsername: "tablestory" }], ...extra } },
  ...over,
});
const list = (integrations: unknown[], metaPublish?: IntegrationsList["metaPublish"]): IntegrationsList => ({ integrations: integrations as never, ...(metaPublish ? { metaPublish } : {}) });
const POSTABLE = { facebook: { canPublish: true }, instagram: { canPublish: true } };

describe("Instagram and Facebook through one Meta login", () => {
  it("both show as connected, and are postable", () => {
    const l = list([meta()], POSTABLE);
    expect(channelConnection(l, "instagram")).toMatchObject({ state: "connected", words: "Connected", canPost: true });
    expect(channelConnection(l, "facebook")).toMatchObject({ state: "connected", words: "Connected", canPost: true });
    expect(postableChannels(l)).toEqual(["instagram", "facebook"]);
  });

  it("every page that decides it reads the same answer for the same list", () => {
    const l = list([meta()], POSTABLE);
    // Create and the Repurpose picker
    expect(postableChannels(l)).toEqual(["instagram", "facebook"]);
    // the Calendar's New post
    expect(metaComposeTargets(l.integrations as never, l.metaPublish).map((t) => t.channel)).toEqual(["facebook", "instagram"]);
    // a recurring rule
    expect(freshChannelOptions(l.integrations, l.metaPublish).map((o) => o.value)).toEqual(["facebook"]);
    // Studio's "use in a post"
    expect(studioConnectedChannels(l.integrations as never, l.metaPublish).sort()).toEqual(["facebook", "instagram"]);
    // the sidebar and the channel pages
    expect([...connectedProviders(l.integrations)].sort()).toEqual(["facebook_pages", "instagram"]);
    // Connected accounts
    const cards = flattenMetaIntegration(l.integrations as never);
    expect(cards.filter((c) => c.connected).map((c) => c.provider).sort()).toEqual(["facebook_pages", "instagram"]);
  });

  it("a login that lists several Pages with none chosen is 'Choose a Page', not 'Connected', and no page offers it as a place to post", () => {
    const many = meta({ pages: [{ pageId: "p1", instagramAccountId: "ig1" }, { pageId: "p2" }] });
    const l = list([many], { facebook: { canPublish: false, why: "no_page_chosen" }, instagram: { canPublish: false, why: "no_page_chosen" } });
    expect(channelConnection(l, "facebook")).toMatchObject({ state: "needs_page", words: "Choose a Page", canPost: false });
    expect(channelConnection(l, "instagram")).toMatchObject({ state: "needs_page", canPost: false });
    expect(postableChannels(l)).toEqual([]);
    expect(metaComposeTargets(l.integrations as never, l.metaPublish)).toEqual([]);
    expect(studioConnectedChannels(l.integrations as never, l.metaPublish)).toEqual([]);
  });

  it("an older api that sends no answer beside the list: the login's own state decides", () => {
    expect(postableChannels(list([meta()]))).toEqual(["instagram", "facebook"]);
  });

  it("says 'Choose a Page' in the same words, and for the same row, as Connected accounts' row", () => {
    const many = { ...meta({ pages: [{ pageId: "p1" }, { pageId: "p2" }] }), provider: "facebook_pages" };
    expect(needsPageChoice(many as never)).toBe(true);
    const l = list([meta({ pages: [{ pageId: "p1" }, { pageId: "p2" }] })], { facebook: { canPublish: false, why: "no_page_chosen" }, instagram: { canPublish: false, why: "no_page_chosen" } });
    expect(channelConnection(l, "facebook").words).toBe(rowStatus({ ...many, status: "active" } as never)!.label);
  });

  it("a Page with no Instagram account linked: Facebook only", () => {
    const l = list([meta({ pages: [{ pageId: "p1", pageName: "Table Story" }] })], { facebook: { canPublish: true }, instagram: { canPublish: false, why: "no_instagram_linked" } });
    expect(channelConnection(l, "facebook").canPost).toBe(true);
    expect(channelConnection(l, "instagram")).toMatchObject({ state: "not_connected", words: "Not connected", canPost: false });
  });
});

describe("the other channels, and the states", () => {
  it("LinkedIn, X and Threads are their own rows", () => {
    const l = list([{ provider: "linkedin_content", connected: true, status: "active" }, { provider: "x", connected: true, status: "active" }, { provider: "threads", connected: false }]);
    expect(postableChannels(l)).toEqual(["linkedin", "x"]);
    expect(channelConnection(l, "threads").state).toBe("not_connected");
  });

  it("a login that needs reconnecting says so, and does not post", () => {
    const l = list([{ provider: "x", connected: false, status: "needs_reauth" }]);
    expect(channelConnection(l, "x")).toMatchObject({ state: "needs_reconnect", words: "Needs reconnecting", canPost: false });
  });

  it("while the list has not arrived nothing is claimed: no 'Not connected' about a list nobody read", () => {
    expect(channelConnections(undefined)).toBeUndefined();
    expect(postableChannels(undefined)).toEqual([]);
    expect(channelConnections(list([]))).toBeDefined();
  });

  it("one set of words", () => {
    expect(CONNECTION_WORDS).toEqual({ connected: "Connected", needs_reconnect: "Needs reconnecting", needs_page: "Choose a Page", not_connected: "Not connected" });
    expect(CHANNEL_KEYS).toEqual(["linkedin", "instagram", "facebook", "x", "threads"]);
  });
});
