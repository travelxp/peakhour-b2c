import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SetupView, VerificationRead } from "@/lib/presence-setup";

/**
 * The setup screens, drawn to static markup from a filled query cache: the gate (the ONE branch the Overview takes), the steps a network offers, the hidden
 * address of a delivery-only business, who sees which button, and the check. The network is a test one ("Acme").
 */

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: unknown }) => createElement("a", { href }, children as never) }));
// the steps load as their own chunk in the app; here they are drawn at once so the markup can be read
const lazy = vi.hoisted(() => ({ steps: null as unknown as { PresenceSetup: (p: never) => unknown } }));
vi.mock("next/dynamic", () => ({ default: () => (p: object) => createElement(lazy.steps.PresenceSetup as never, p as never) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1", name: "Acme Bakes" } }) }));
// the business has a known zone here (UTC, as these days were written): with no zone known the check block draws no day at all (SETGEN round 14: never a guessed clock)
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => "UTC", useBusinessZoneState: () => ({ zone: "UTC", ready: true, failed: false, unset: false, retry: () => {} }) }));
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {},
  api: { get: async () => { throw new Error("no network in this test"); }, put: async () => undefined, post: async () => undefined },
}));
vi.mock("@/components/drive/drive-picker", () => ({ DrivePicker: ({ trigger }: { trigger: unknown }) => createElement("span", { "data-drive": "1" }, trigger as never) }));

lazy.steps = await import("@/components/presence/presence-setup-steps");
const { PresenceSetupGate } = await import("@/components/presence/presence-setup");
const { presenceSetupKey, presenceSetupVerificationKey } = await import("@/hooks/use-presence-setup");

const DRAFT: NonNullable<SetupView["draft"]> = {
  name: "Acme Bakes", category: { id: "c1", label: "Bakery" }, categoryHint: null, serviceAreaOnly: false, serviceAreas: [],
  address: { line1: "1 High St", city: "Pune", country: "IN" }, phone: null, website: "https://acme.example", description: "Fresh bread",
  regularHours: [], mediaIds: [], seededFrom: ["profile"], confirmedAt: null, issues: [],
};
const VIEW: SetupView = {
  network: "net_a", label: "Acme", steps: { find: true, draft: true, create: true, verification: true },
  connection: { state: "not_connected", managedCount: 0, managesPlace: false, managesChosen: false, manageUrl: "https://manage.example/claim", connectHref: "/dashboard/integrations", pickerPath: "locations" },
  canEdit: true, canCreate: true, writes: { released: true, reason: null }, find: null, draft: null, verified: false, place: null, createStarted: false, verification: null,
};
const READ: VerificationRead = { state: "pending", method: "postcard", requestedAt: "2026-12-03T10:00:00.000Z", expectedBy: "2026-12-08T10:00:00.000Z", reminderDueAt: "2999-12-08T10:00:00.000Z", reminderSent: false, options: [{ method: "postcard", expectedDays: 5 }], manageUrl: "https://manage.example", start: true, complete: true };

const scope = (network = "net_a") => ({ panelNetwork: network, panelsReady: true }) as never;

function draw(view: SetupView | null, read: VerificationRead | null = null, scopeNet?: string, readFails = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, retryOnMount: false } } });
  if (view) qc.setQueryData(presenceSetupKey("net_a"), view);
  if (readFails) qc.getQueryCache().build(qc, { queryKey: presenceSetupVerificationKey("net_a") }).setState({ status: "error", error: new Error("down"), fetchStatus: "idle", dataUpdatedAt: 0, errorUpdatedAt: Date.now(), fetchFailureCount: 1 } as never);
  if (read) qc.setQueryData(presenceSetupVerificationKey("net_a"), { verification: read });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(PresenceSetupGate as never, { scope: scope(scopeNet) } as never, createElement("p", null, "THE OVERVIEW"))));
}

describe("the gate on the Overview", () => {
  it("draws the setup instead of the Overview when no listing is connected", () => {
    const html = draw(VIEW);
    expect(html).toContain("Is Acme already showing you?");
    expect(html).not.toContain("THE OVERVIEW");
  });
  it("draws the Overview for a business that is connected and has no place of this setup", () => {
    expect(draw({ ...VIEW, connection: { ...VIEW.connection, state: "connected", managedCount: 1 } })).toContain("THE OVERVIEW");
  });
  it("keeps the setup while the place is unverified, and gives the Overview back once it is verified", () => {
    const connected: SetupView = { ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, place: { ref: "p/1", via: "created", linked: true }, connection: { ...VIEW.connection, state: "connected", managedCount: 1, managesPlace: true } };
    const waiting = draw(connected, READ);
    expect(waiting).toContain("Acme is checking it is yours");
    expect(waiting).not.toContain("THE OVERVIEW");
    expect(draw(connected, { ...READ, state: "verified" })).toContain("THE OVERVIEW");
  });
  it("a lapsed connection keeps the Overview", () => {
    expect(draw({ ...VIEW, connection: { ...VIEW.connection, state: "needs_reconnect", managedCount: 1 } })).toContain("THE OVERVIEW");
  });
  it("draws the Overview when the network offers no step, or when nothing could be read", () => {
    expect(draw({ ...VIEW, steps: { find: false, draft: false, create: false, verification: false } })).toContain("THE OVERVIEW");
    expect(draw(null)).not.toContain("Is Acme already showing you?");
  });
});

describe("a stored or unreadable check", () => {
  const placed: SetupView = { ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, place: { ref: "p/1", via: "created", linked: true }, connection: { ...VIEW.connection, state: "connected", managedCount: 1, managesPlace: true } };
  it("a check that could not be read keeps the Overview, never hides it", () => {
    const html = draw(placed, null, undefined, true);
    expect(html).toContain("THE OVERVIEW");
  });
  it("a check that could not be read does not hide the setup when no listing is connected", () => {
    const html = draw({ ...placed, connection: { ...placed.connection, state: "not_connected", managedCount: 0 } }, null, undefined, true);
    expect(html).not.toContain("THE OVERVIEW");
  });
  it("a place stored as verified draws the Overview without reading the check", () => {
    expect(draw({ ...placed, verified: true })).toContain("THE OVERVIEW");
  });
});

describe("'This is mine' on a place the account does not manage", () => {
  const found = (managesChosen: boolean, manageUrl: string | null = "https://manage.example/claim"): SetupView => ({
    ...VIEW,
    connection: { ...VIEW.connection, state: "connected", managesChosen, manageUrl },
    find: { searchedAt: "2026-12-01T00:00:00Z", query: { name: "Acme" }, hits: [{ ref: "p/1", name: "Acme Bakes", address: "1 High St" }], decision: "mine", chosenRef: "p/1" },
  });
  it("sends the person to the network's own claim page, then back to connect again, and does not promise", () => {
    const html = draw(found(false));
    expect(html).toContain('href="https://manage.example/claim"');
    expect(html).toContain("I have claimed it, connect again");
    expect(html).not.toContain("we will use that place instead of making a new one.</span>");
  });
  it("without a claim page it still offers connecting again", () => {
    const html = draw(found(false, null));
    expect(html).not.toContain("manage.example");
    expect(html).toContain("I have claimed it, connect again");
  });
  it("before an account is connected there is nothing to claim yet: it says connect first", () => {
    const html = draw({ ...found(false), connection: { ...found(false).connection, state: "not_connected" } });
    expect(html).toContain("Connect your account below first");
    expect(html).not.toContain("I have claimed it");
  });
  it("an account that already manages it needs no claim step", () => {
    const html = draw(found(true));
    expect(html).not.toContain("I have claimed it");
    expect(html).toContain("Your account manages that place");
  });
});

describe("the steps", () => {
  it("draws only the steps the network offers", () => {
    const html = draw({ ...VIEW, steps: { find: false, draft: false, create: false, verification: true } });
    expect(html).not.toContain("already showing you");
    expect(html).not.toContain("prepare your listing");
    expect(html).not.toContain("Create my listing");
  });
  it("a delivery-only draft shows areas and no address field", () => {
    const html = draw({ ...VIEW, draft: { ...DRAFT, serviceAreaOnly: true, serviceAreas: ["Pune"], address: { country: "IN" } } });
    expect(html).toContain("Areas you serve");
    // the address is not asked for as a public one: only a private box for the code, and the held street is never drawn
    expect(html).toContain("Where we can send the code (private)");
    expect(html).not.toContain("Building or area");
    expect(html).not.toContain("1 High St");
  });
  it("a visiting business shows the street address and the Drive picker", () => {
    const html = draw({ ...VIEW, draft: DRAFT });
    expect(html).toContain("Street address");
    expect(html).toContain('data-drive="1"');
  });
  it("shows the search hits with 'This is mine' and 'None of these'", () => {
    const html = draw({ ...VIEW, find: { searchedAt: "2026-12-01T00:00:00Z", query: { name: "Acme" }, hits: [{ ref: "p/1", name: "Acme Bakes", address: "1 High St" }], decision: null, chosenRef: null } });
    expect(html).toContain("This is mine");
    expect(html).toContain("None of these");
  });
  it("create sits behind a button an admin sees; an editor is told who creates", () => {
    const base: SetupView = { ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, connection: { ...VIEW.connection, state: "connected", managedCount: 0 } };
    expect(draw(base)).toContain("Create my listing on Acme");
    const editor = draw({ ...base, canCreate: false });
    expect(editor).not.toContain("Create my listing on Acme");
    expect(editor).toContain("An admin or owner creates the listing.");
  });
  it("a network whose writes are held says so and does not offer the button as live", () => {
    const html = draw({ ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, connection: { ...VIEW.connection, state: "connected" }, writes: { released: false, reason: "Peakhour is still setting this up." } });
    expect(html).toContain("Peakhour is still setting this up.");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Create my listing on Acme/);
  });
  it("the check says what was sent, when it arrives, and that a reminder is coming; and the ready-while-you-wait card links to Web pages", () => {
    const html = draw({ ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, place: { ref: "p/1", via: "created", linked: true }, connection: { ...VIEW.connection, state: "connected", managedCount: 1, managesPlace: true } }, READ);
    expect(html).toContain("postcard sent 3 Dec");
    expect(html).toContain("Usually arrives in about 5 days.");
    expect(html).toContain("We will email you a reminder");
    expect(html).toContain('href="/dashboard/website/pages"');
    expect(html).toContain("start after Acme has verified the listing");
  });
});

describe("the check block, as drawn (postcard sent, to where, how long, enter the code)", () => {
  const placed: SetupView = { ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, place: { ref: "p/1", via: "created", linked: true }, connection: { ...VIEW.connection, state: "connected", managedCount: 1, managesPlace: true } };
  it("★★★says where the postcard went and how long its code is good, when the api told it, and offers Enter the code", () => {
    const html = draw(placed, { ...READ, sentTo: "12 MG Road, Kochi", codeValidDays: 30 });
    expect(html).toContain("postcard sent 3 Dec");
    expect(html).toContain("Postcard to 12 MG Road, Kochi");
    expect(html).toContain("Usually arrives in about 5 days. The code on it is valid for 30 days.");
    expect(html).toMatch(/<a[^>]*href="#setup-code"[^>]*>Enter the code<\/a>/);
  });
  it("★★★claims nothing the api did not say: no address, no validity, no arrival when they are unknown", () => {
    const html = draw(placed, { ...READ, expectedBy: null });
    expect(html).toContain("postcard sent 3 Dec");
    expect(html).not.toContain("Postcard to");
    expect(html).not.toContain("valid for");
    expect(html).not.toContain("Usually arrives");
  });
  it("★★no sent day, no block (never an invented date)", () => {
    const html = draw(placed, { ...READ, requestedAt: null, sentTo: "12 MG Road, Kochi", codeValidDays: 30 });
    expect(html).not.toContain("check-block");
    expect(html).not.toContain("Postcard to");
  });
  it("where Peakhour cannot take the code, Enter the code opens the network's own page", () => {
    const html = draw(placed, { ...READ, complete: false });
    expect(html).toMatch(/<a[^>]*href="https:\/\/manage.example"[^>]*>Enter the code<\/a>/);
  });
});

describe("A3-14: a stopped login reads in the one connection word", () => {
  it("the create step says 'Needs reconnecting' (CONNECTION_WORDS), not its own wording", () => {
    const view: SetupView = { ...VIEW, draft: { ...DRAFT, confirmedAt: "2026-12-01T00:00:00Z" }, connection: { ...VIEW.connection, state: "needs_reconnect", managedCount: 0 } };
    const qc = new QueryClient();
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(lazy.steps.PresenceSetup as never, { network: "net_a", view } as never)));
    expect(html).toContain("Acme: Needs reconnecting. Reconnect it to go on.");
    expect(html).not.toContain("stopped accepting");
  });
});
