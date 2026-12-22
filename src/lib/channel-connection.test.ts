import { describe, expect, it } from "vitest";
import { CHANNEL_KEYS, CONNECTION_WORDS, channelConnection, channelConnections, listedProviders, metaRefusal, postableChannels, providerConnection, type IntegrationsList } from "./channel-connection";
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
    expect([...listedProviders(l)].sort()).toEqual(["facebook_pages", "instagram"]);
    expect([...listedProviders(l)].sort()).toEqual([...connectedProviders(l.integrations)].sort());
    expect(providerConnection(l, "facebook_pages")).toBe("connected");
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
    expect(CONNECTION_WORDS).toEqual({ connected: "Connected", needs_reconnect: "Needs reconnecting", needs_page: "Choose a Page", needs_instagram: "Link Instagram to your Page", needs_login_choice: "Choose which login posts", needs_pages_login: "Connect your Facebook Page", not_connected: "Not connected" });
    expect(CHANNEL_KEYS).toEqual(["linkedin", "instagram", "facebook", "x", "threads"]);
  });
});

describe("any refusal from the api is 'not postable', with the right words", () => {
  // Page A is chosen and has no Instagram; Page B (not chosen) has one: Instagram lists as connected, and the scheduler cannot post to it.
  const twoPages = meta({ pages: [{ pageId: "pa", pageName: "Page A" }, { pageId: "pb", pageName: "Page B", instagramAccountId: "igb" }], selectedPageId: "pa" });
  const l = list([twoPages], { facebook: { canPublish: true }, instagram: { canPublish: false, why: "no_instagram_linked" } });

  it("Page A (no Instagram) chosen, Page B has one: Facebook is postable, Instagram says 'Link Instagram to your Page'", () => {
    expect(channelConnection(l, "facebook")).toMatchObject({ state: "connected", canPost: true });
    expect(channelConnection(l, "instagram")).toMatchObject({ state: "needs_instagram", words: "Link Instagram to your Page", canPost: false });
    expect(postableChannels(l)).toEqual(["facebook"]);
  });

  it("the Calendar's New post, Studio and a recurring rule do not offer the refused Instagram either", () => {
    expect(metaComposeTargets(l.integrations as never, l.metaPublish).map((t) => t.channel)).toEqual(["facebook"]);
    expect(studioConnectedChannels(l.integrations as never, l.metaPublish)).toEqual(["facebook"]);
    // the sidebar still lists it: the connection exists and its page says what to fix
    expect(listedProviders(l).has("instagram")).toBe(true);
  });

  it("each reason has its words; an unknown reason still refuses", () => {
    expect(metaRefusal({ canPublish: false, why: "no_page_chosen" })).toBe("needs_page");
    expect(metaRefusal({ canPublish: false, why: "no_instagram_linked" })).toBe("needs_instagram");
    expect(metaRefusal({ canPublish: false, why: "no_pages_login" })).toBe("needs_pages_login");
    expect(CONNECTION_WORDS.needs_pages_login).toBe("Connect your Facebook Page");
    expect(metaRefusal({ canPublish: false, why: "no_login" })).toBe("not_connected");
    expect(metaRefusal({ canPublish: false, why: "several_logins" })).toBe("needs_login_choice");
    expect(metaRefusal({ canPublish: false, why: "needs_reconnect" })).toBe("needs_reconnect");
    expect(metaRefusal({ canPublish: false, why: "something_new" })).toBe("needs_reconnect");
    expect(metaRefusal({ canPublish: false })).toBe("needs_reconnect");
    expect(metaRefusal({ canPublish: true })).toBeNull();
    expect(metaRefusal(undefined)).toBeNull();
    for (const why of ["something_new"]) {
      const ll = list([meta()], { facebook: { canPublish: false, why }, instagram: { canPublish: true } });
      expect(channelConnection(ll, "facebook")).toMatchObject({ state: "needs_reconnect", canPost: false });
      expect(postableChannels(ll)).not.toContain("facebook");
    }
  });

  it("Connected accounts' pill says the same words", () => {
    const row = { provider: "instagram", name: "Instagram", availability: "available", connected: true, status: "active", account: { name: "x", extra: {} } };
    expect(rowStatus(row, l.metaPublish)).toEqual({ tone: "high", label: "Link Instagram to your Page" });
    expect(rowStatus(row, { instagram: { canPublish: true } })).toEqual({ tone: "ok", label: "Connected" });
    expect(rowStatus(row)).toEqual({ tone: "ok", label: "Connected" });
  });

  it("several logins that could post: 'Choose which login posts', not postable, and the pill says it", () => {
    const l2 = list([meta()], { facebook: { canPublish: false, why: "several_logins" }, instagram: { canPublish: false, why: "several_logins" } });
    expect(channelConnection(l2, "facebook")).toMatchObject({ state: "needs_login_choice", words: "Choose which login posts", canPost: false });
    expect(postableChannels(l2)).toEqual([]);
    expect(metaComposeTargets(l2.integrations as never, l2.metaPublish)).toEqual([]);
    const row = { provider: "facebook_pages", name: "Facebook", availability: "available", connected: true, status: "active", account: { name: "x", extra: {} } };
    expect(rowStatus(row, l2.metaPublish)).toEqual({ tone: "high", label: "Choose which login posts" });
  });

  it("other providers are judged by their own login", () => {
    expect(providerConnection(list([{ provider: "tiktok", connected: true, status: "active" }]), "tiktok")).toBe("connected");
    expect(providerConnection(list([]), "tiktok")).toBe("not_connected");
  });
});

describe("one answer everywhere: Connected accounts' pill, the shared rule and the sidebar agree (round 2)", () => {
  const cases: Array<[string, IntegrationsList]> = [
    ["working", list([meta()], POSTABLE)],
    ["no login (the api says so)", list([meta()], { facebook: { canPublish: false, why: "no_login" }, instagram: { canPublish: false, why: "no_login" } })],
    ["choose a Page", list([meta()], { facebook: { canPublish: false, why: "no_page_chosen" }, instagram: { canPublish: false, why: "no_page_chosen" } })],
    ["link Instagram", list([meta()], { facebook: { canPublish: true }, instagram: { canPublish: false, why: "no_instagram_linked" } })],
    ["several logins", list([meta()], { facebook: { canPublish: false, why: "several_logins" }, instagram: { canPublish: false, why: "several_logins" } })],
    ["needs reconnect", list([meta()], { facebook: { canPublish: false, why: "needs_reconnect" }, instagram: { canPublish: false, why: "needs_reconnect" } })],
    ["older api, no answer", list([meta()])],
  ];
  it.each(cases)("%s: the pill's words are providerConnection's words, and the sidebar lists it unless it is 'Not connected'", (_n, l) => {
    for (const provider of ["facebook_pages", "instagram"]) {
      const state = providerConnection(l, provider);
      const row = flattenMetaIntegration(l.integrations as never).find((r) => r.provider === provider)!;
      const pill = rowStatus({ ...(row as object), name: provider, availability: "available" } as never, l.metaPublish);
      expect(pill?.label, provider).toBe(CONNECTION_WORDS[state]);
      expect(listedProviders(l).has(provider), provider).toBe(state !== "not_connected");
      expect(channelConnection(l, provider === "facebook_pages" ? "facebook" : "instagram").state).toBe(state);
    }
  });
});

describe("RECONNECT_STATUSES is derived from the one list of recoverable statuses", () => {
  it("is RECOVERABLE_STATUSES without `error`", async () => {
    const { RECONNECT_STATUSES, statusNeedsReconnect } = await import("./channel-connection");
    const { RECOVERABLE_STATUSES } = await import("./integration-card-state");
    expect([...RECONNECT_STATUSES]).toEqual(RECOVERABLE_STATUSES.filter((s) => s !== "error"));
    expect(statusNeedsReconnect("error")).toBe(false);
    expect(statusNeedsReconnect("needs_reauth")).toBe(true);
  });
});
