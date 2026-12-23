import { describe, expect, it } from "vitest";
import { formatCheckedInZone, metricsWords, formatSyncedInZone, syncWords, groupCount, needsPageChoice, offersReconnect, rowAction, rowDetail, rowName, rowStatus, type RowInput } from "./integrations-row";

const base: RowInput = { provider: "beehiiv", name: "Beehiiv", availability: "live", connected: false };
const row = (o: Partial<RowInput>): RowInput => ({ ...base, ...o });
const fmt = (iso: string) => `on ${iso}`;
const pages2 = [{ pageId: "1", pageName: "A" }, { pageId: "2", pageName: "B" }];

describe("rowName", () => {
  it("shows the apps a merchant knows, never Meta", () => {
    expect(rowName({ provider: "facebook_pages", name: "Facebook Pages" })).toBe("Facebook");
    expect(rowName({ provider: "meta_ads", name: "Meta Ads" })).toBe("Instagram and Facebook ads");
    expect(rowName({ provider: "whatsapp", name: "WhatsApp Business" })).toBe("WhatsApp");
    expect(rowName({ provider: "beehiiv", name: "Beehiiv" })).toBe("Beehiiv");
  });
});

describe("rowStatus", () => {
  it("a word for every state", () => {
    expect(rowStatus(row({ connected: true, status: "active" }))).toEqual({ tone: "ok", label: "Connected" });
    expect(rowStatus(row({ status: "needs_reauth" }))?.label).toBe("Needs reconnecting");
    expect(rowStatus(row({ availability: "coming_soon" }))?.label).toBe("Coming soon");
    expect(rowStatus(row({}))).toBeNull();
  });
  it("several Pages and none chosen is a choice, not Connected", () => {
    const r = row({ provider: "facebook_pages", connected: true, account: { name: "2 pages", extra: { pages: pages2 } } });
    expect(needsPageChoice(r)).toBe(true);
    expect(rowStatus(r)?.label).toBe("Choose a Page");
    expect(rowDetail(r, fmt)).toMatch(/Choose the Page this business uses/);
    const chosen = row({ ...r, account: { name: "2 pages", extra: { pages: pages2, capabilities: { pages: { activeResourceId: "2" } } } } });
    expect(needsPageChoice(chosen)).toBe(false);
    expect(rowStatus(chosen)?.label).toBe("Connected");
  });
  it("one Page needs no choice", () => {
    expect(needsPageChoice(row({ provider: "facebook_pages", connected: true, account: { name: "A", extra: { pages: [pages2[0]] } } }))).toBe(false);
  });
});

describe("rowAction", () => {
  it("connect, reconnect, channel link, campaigns link", () => {
    expect(rowAction(row({}))).toEqual({ kind: "connect" });
    // Facebook is connected and ads are not: the ads card carries the shared login's "active" and still needs its Connect.
    expect(rowAction(row({ provider: "meta_ads", connected: false, status: "active" }))).toEqual({ kind: "connect" });
    expect(rowAction(row({ status: "expired" }))).toEqual({ kind: "reconnect" });
    expect(rowAction(row({ provider: "linkedin_content", connected: true }))).toEqual({ kind: "link", href: "/dashboard/content/linkedin", label: "Open channel" });
    expect(rowAction(row({ provider: "google_ads", connected: true }))).toMatchObject({ kind: "link", label: "Open Campaigns" });
    expect(rowAction(row({ connected: true }))).toEqual({ kind: "none" });
  });
  it("a coming-soon provider has no Connect; a broken one has Reconnect only where it can work (Shopify)", () => {
    expect(rowAction(row({ availability: "coming_soon" }))).toEqual({ kind: "none" });
    expect(offersReconnect(row({ availability: "coming_soon", status: "error" }))).toBe(false);
    expect(rowAction(row({ availability: "coming_soon", status: "error" }))).toEqual({ kind: "none" });
    expect(offersReconnect(row({ provider: "shopify", availability: "coming_soon", status: "error" }))).toBe(true);
  });
});

describe("rowDetail", () => {
  it("connected: account, email and the last sync, one line", () => {
    const r = row({ connected: true, lastSyncAt: "2026-12-01", account: { name: "Spice Letter", extra: { email: "a@b.co" } } });
    expect(rowDetail(r, fmt)).toBe("Spice Letter · a@b.co · synced on 2026-12-01");
  });
  it("broken: the error, else a plain line; gated and broken says so", () => {
    expect(rowDetail(row({ status: "error", lastError: "Token revoked" }), fmt)).toBe("Token revoked");
    expect(rowDetail(row({ status: "error" }), fmt)).toBe("Sign in again to keep it working.");
    expect(rowDetail(row({ status: "error", availability: "coming_soon" }), fmt)).toMatch(/Contact support/);
    expect(rowDetail(row({ status: "error", availability: "coming_soon", lastError: "Token revoked" }), fmt)).toMatch(/Contact support.*Token revoked/);
  });
  it("not connected: the description", () => {
    expect(rowDetail(row({ description: "Newsletter" }), fmt)).toBe("Newsletter");
  });
});

describe("groupCount", () => {
  it("counts what the group is about", () => {
    expect(groupCount("none", [{ connected: false }, { connected: false }])).toBe("2 available");
    expect(groupCount("fix", [{ connected: false }])).toBe("1 account");
    expect(groupCount("social", [{ connected: true }, { connected: true }])).toBe("2 connected");
  });
});

describe("rowDetail: one sync shape (A3-8, A3-9, A3-10)", () => {
  const live = row({ connected: true, status: "active", lastSyncAt: "2026-12-20" });
  it("a passing failure shows Last synced and the last failed try", () => {
    const r = { ...live, syncState: { lastOkAt: "2026-12-20", lastFailedAt: "2026-12-22", lastError: "the app returned an error" } };
    expect(rowDetail(r, fmt)).toBe("last synced on 2026-12-20 · last try failed on 2026-12-22 (the app returned an error)");
  });
  it("a Meta login with no lastSyncAt shows the outside-posts sync's own record", () => {
    expect(rowDetail({ ...live, lastSyncAt: undefined, syncState: { lastOkAt: "2026-12-21" } }, fmt)).toBe("synced on 2026-12-21");
    expect(rowDetail({ ...live, lastSyncAt: undefined, syncState: { lastFailedAt: "2026-12-22" } }, fmt)).toBe("not synced yet · last try failed on 2026-12-22");
  });
  it("orders have their own read time", () => {
    expect(rowDetail({ ...live, syncState: { lastOkAt: "2026-12-20", ordersOkAt: "2026-12-22" } }, fmt)).toBe("synced on 2026-12-20 · orders read on 2026-12-22");
  });
  it("a failed orders pass is shown beside the orders read time", () => {
    expect(rowDetail({ ...live, syncState: { lastOkAt: "2026-12-20", ordersOkAt: "2026-12-20", ordersFailedAt: "2026-12-22", ordersError: "2 of 9 orders could not be saved" } }, fmt)).toBe("synced on 2026-12-20 · orders read on 2026-12-20 · orders: last try failed on 2026-12-22 (2 of 9 orders could not be saved)");
  });
  it("no failure, no word about one", () => {
    expect(rowDetail(live, fmt)).toBe("synced on 2026-12-20");
  });
});

describe("review round 1 (b2c)", () => {
  const login = { provider: "facebook", name: "Facebook", availability: "available", connected: true, status: "active", syncState: { lastFailedAt: "2026-12-22", lastError: "Instagram: the login needs reconnecting" }, lastSyncAt: "2026-12-20" };
  it("the outside-posts sync state (Facebook AND Instagram posts) stays on those two cards; Meta Ads and WhatsApp carry none", async () => {
    const { flattenMetaIntegration } = await import("@/lib/integrations-meta");
    const cards = flattenMetaIntegration([login as never]) as Array<{ provider: string; syncState?: unknown }>;
    expect(cards.map((c) => [c.provider, c.syncState !== undefined])).toEqual([["facebook_pages", true], ["instagram", true], ["meta_ads", false], ["whatsapp", false]]);
  });
  it("Pages card switched off, Instagram connected, sync failed: the failure shows on the Instagram row", async () => {
    const { flattenMetaIntegration } = await import("@/lib/integrations-meta");
    const row = { ...login, account: { name: "x", extra: { pages: [{ pageId: "p1", instagramAccountId: "ig1" }], capabilities: { pages: { enabled: false } } } } };
    const cards = flattenMetaIntegration([row as never]) as unknown as Array<RowInput & { connected: boolean }>;
    expect(cards.find((c) => c.provider === "facebook_pages")?.connected).toBe(false);
    const ig = cards.find((c) => c.provider === "instagram")!;
    expect(ig.connected).toBe(true);
    expect(rowDetail(ig, fmt)).toContain("last try failed on 2026-12-22 (Instagram: the login needs reconnecting)");
  });
  it("with a sync state, 'last synced' comes only from its own lastOkAt: another sync's lastSyncAt never pairs with this failure", () => {
    const r = { ...login, syncState: { lastFailedAt: "2026-12-20", lastError: "boom" }, lastSyncAt: "2026-12-22" } as RowInput;
    expect(syncWords(r, fmt)).toEqual(["not synced yet · last try failed on 2026-12-20 (boom)"]);
    expect(syncWords({ ...r, syncState: undefined }, fmt)).toEqual(["synced on 2026-12-22"]);
  });
  it("dates are the business's day, not the person's or the browser's", () => {
    // 23:30 UTC on 22 Dec is already 23 Dec in India and still 22 Dec in New York
    expect(formatSyncedInZone("2026-12-22T23:30:00Z", "Asia/Kolkata", "en-GB")).toBe("23 Dec");
    expect(formatSyncedInZone("2026-12-22T23:30:00Z", "America/New_York", "en-GB")).toBe("22 Dec");
  });
  it("a Pages or Instagram card whose login has no Pages permission offers Connect (a fresh Meta sign-in), and says the one word", () => {
    const row = { provider: "facebook_pages", name: "Facebook Pages", availability: "available", connected: true, status: "active", account: { name: "x", extra: { pages: [{ pageId: "p1" }] } } };
    const answer = { facebook: { canPublish: false, why: "no_pages_login" } };
    expect(rowAction(row, answer)).toEqual({ kind: "connect" });
    expect(rowStatus(row, answer)).toEqual({ tone: "high", label: "Connect your Facebook Page" });
    expect(rowAction(row, { facebook: { canPublish: true } })).toEqual({ kind: "none" });
    expect(rowAction(row)).toEqual({ kind: "none" });
  });
});

describe("metricsWords (A3-18)", () => {
  const f = (iso: string) => (iso.startsWith("2026-12-12") ? "12 Dec" : iso.startsWith("2026-12-20") ? "20 Dec" : "");
  it("says since when with a good read on record, and when it failed without one (never 'not read yet')", () => {
    expect(metricsWords({ metrics: { instagram: { lastOkAt: "2026-12-12T00:00:00Z", lastFailedAt: "2026-12-20T00:00:00Z", lastError: "why" } } }, "instagram", "Instagram", f)).toBe("Your Instagram numbers have not updated since 12 Dec: why.");
    expect(metricsWords({ metrics: { instagram: { lastFailedAt: "2026-12-20T00:00:00Z", lastError: "why" } } }, "instagram", "Instagram", f)).toBe("Your Instagram numbers did not update on 20 Dec: why.");
  });
  it("leaves a clause out when its date cannot be formatted, and says nothing without a failure", () => {
    expect(metricsWords({ metrics: { x: { lastOkAt: "bad", lastFailedAt: "2026-12-20T00:00:00Z" } } }, "x", "X", f)).toBe("Your X numbers did not update on 20 Dec.");
    expect(metricsWords({ metrics: { x: { lastFailedAt: "bad" } } }, "x", "X", f)).toBe("Your X numbers did not update.");
    expect(metricsWords({ metrics: { x: { lastOkAt: "2026-12-12T00:00:00Z" } } }, "x", "X", f)).toBeNull();
    expect(metricsWords(undefined, "x", "X", f)).toBeNull();
  });
});

describe("formatCheckedInZone (Google last-checked time, business zone)", () => {
  const now = new Date("2026-12-22T19:00:00Z"); // 00:30 on 23 Dec in Asia/Kolkata, still 22 Dec in UTC
  it("★'today' is the BUSINESS's day, not UTC's or the browser's", () => {
    expect(formatCheckedInZone("2026-12-22T18:00:00Z", "Asia/Kolkata", now)).toBe("22 Dec, 23:30");
    expect(formatCheckedInZone("2026-12-22T18:00:00Z", "UTC", now)).toBe("18:00 today");
  });
  it("24-hour time, and '' for a date it cannot read", () => {
    expect(formatCheckedInZone("2026-12-22T19:00:00Z", "Asia/Kolkata", now)).toBe("00:30 today");
    expect(formatCheckedInZone("not a date", "UTC", now)).toBe("");
  });
});
