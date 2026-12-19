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
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {},
  api: { get: async () => { throw new Error("no network in this test"); }, put: async () => undefined, post: async () => undefined },
}));
vi.mock("@/components/drive/drive-picker", () => ({ DrivePicker: ({ trigger }: { trigger: unknown }) => createElement("span", { "data-drive": "1" }, trigger as never) }));

const { PresenceSetupGate } = await import("@/components/presence/presence-setup");
const { presenceSetupKey, presenceSetupVerificationKey } = await import("@/hooks/use-presence-setup");

const DRAFT: NonNullable<SetupView["draft"]> = {
  name: "Acme Bakes", category: { id: "c1", label: "Bakery" }, categoryHint: null, serviceAreaOnly: false, serviceAreas: [],
  address: { line1: "1 High St", city: "Pune", country: "IN" }, phone: null, website: "https://acme.example", description: "Fresh bread",
  regularHours: [], mediaIds: [], seededFrom: ["profile"], confirmedAt: null, issues: [],
};
const VIEW: SetupView = {
  network: "net_a", label: "Acme", steps: { find: true, draft: true, create: true, verification: true },
  connection: { state: "not_connected", managedCount: 0, managesPlace: false, connectHref: "/dashboard/integrations", pickerPath: "locations" },
  canEdit: true, canCreate: true, writes: { released: true, reason: null }, find: null, draft: null, place: null, createStarted: false, verification: null,
};
const READ: VerificationRead = { state: "pending", method: "postcard", requestedAt: "2026-12-03T10:00:00.000Z", expectedBy: "2026-12-08T10:00:00.000Z", reminderDueAt: "2999-12-08T10:00:00.000Z", reminderSent: false, options: [{ method: "postcard", expectedDays: 5 }], manageUrl: "https://manage.example", start: true, complete: true };

const scope = (network = "net_a") => ({ panelNetwork: network, panelsReady: true }) as never;

function draw(view: SetupView | null, read: VerificationRead | null = null, scopeNet?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  if (view) qc.setQueryData(presenceSetupKey("net_a"), view);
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
    expect(html).toContain("A postcard was sent on 3 Dec.");
    expect(html).toContain("usually arrives by 8 Dec");
    expect(html).toContain("We will email you a reminder");
    expect(html).toContain('href="/dashboard/website/pages"');
    expect(html).toContain("start after Acme has verified the listing");
  });
});
