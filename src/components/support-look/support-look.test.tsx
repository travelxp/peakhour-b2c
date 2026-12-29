// @vitest-environment jsdom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ path: "/dashboard", role: "owner", ticket: vi.fn(), answer: vi.fn(), allowed: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { name: "Kora Living" }, org: { _id: "o" }, orgs: [{ _id: "o", role: h.role }] }) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d.slice(11, 16), formatDateTime: (d: string) => `at ${d.slice(11, 16)}` }) }));
vi.mock("@/lib/api/support-look", () => ({ supportLookApi: { ticket: h.ticket, answer: h.answer, allowed: h.allowed } }));

const { LookBar, LookOver, LookPage } = await import("./look-shell");
const { TicketLook } = await import("./ticket-look");
const { AllowedLooks } = await import("./allowed-looks");
const { resetSupportLook } = await import("@/lib/support-look");

let root: Root | undefined;
let host: HTMLElement;
const wait = (ms = 0) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const flush = async () => {
  for (let i = 0; i < 6; i++) await wait();
};
async function show(ui: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>));
  await flush();
}
const text = () => host.textContent ?? "";
const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent);
async function press(name: string) {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent === name);
  if (!b) throw new Error(`no button "${name}", only ${buttons().join(", ")}`);
  await act(async () => b.click());
  await flush();
}

const info = (left = 761_000) => ({ orgId: "o", businessName: "Kora Living", ticketNumber: "1182", allowedByName: "Priya", linkedinLeftOut: true, endsAt: Date.now() + left, pages: [/^\/$/] });
const base = { ticketOpen: true, looks: [] };
const YES = { ...base, state: "allowed", allowedByName: "Priya", allowedAt: "2026-12-29T14:20:00Z", allowedUntil: "2027-01-01T14:20:00Z" };

beforeEach(() => {
  for (const f of [h.ticket, h.answer, h.allowed]) f.mockReset();
  h.path = "/dashboard";
  h.role = "owner";
  resetSupportLook();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  host?.remove();
  vi.unstubAllGlobals();
});

describe("the page during a look", () => {
  it("★is drawn only once the server has put it on the record", async () => {
    resetSupportLook({ phase: "on", info: info() }, "t");
    let done: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (done = r))));
    await show(<LookPage>the page</LookPage>);
    expect(text()).not.toContain("the page");
    done(new Response("{}", { status: 503 }));
    await flush();
    expect(text()).toContain("We couldn’t record this, so it stays closed. Try again.");
    await press("Try again");
    done(new Response("{}", { status: 200 }));
    await flush();
    expect(text()).toBe("the page");
  });
  it("★a page that is not on the list is closed, and nothing is asked for", async () => {
    resetSupportLook({ phase: "on", info: info() }, "t");
    h.path = "/dashboard/leads";
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await show(<LookPage>the page</LookPage>);
    expect(text()).toContain("Closed to staff");
    expect(text()).not.toContain("the page");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("★nothing is drawn before the list of pages is here", async () => {
    resetSupportLook({ phase: "on", info: null }, "t");
    await show(<LookPage>the page</LookPage>);
    expect(text()).toBe("");
  });
  it("changes nothing for everyone else", async () => {
    h.path = "/dashboard/leads";
    await show(
      <>
        <LookBar />
        <LookOver />
        <LookPage>the page</LookPage>
      </>,
    );
    expect(text()).toBe("the page");
  });
  it("the bar says whose Dashboard it is and counts down; at zero the look is over", async () => {
    resetSupportLook({ phase: "on", info: info(1_200) }, "t");
    await show(
      <>
        <LookBar />
        <LookOver />
      </>,
    );
    expect(text()).toContain("Kora Living, as the merchant sees it. You can only look. Allowed by Priya, ticket #1182.");
    expect(text()).toMatch(/0:0[12] left/);
    await wait(2_300);
    expect(text()).toContain("Your 15 minutes are over.");
    expect(text()).not.toContain("as the merchant sees it");
  });
});

describe("the merchant's side", () => {
  it("an owner lets support look, and stops it", async () => {
    h.ticket.mockResolvedValue({ ...base, state: "none" });
    h.answer.mockResolvedValueOnce(YES).mockResolvedValueOnce({ ...base, state: "refused" });
    await show(<TicketLook id="t1" ticketNumber="1182" />);
    await press("Let support look");
    expect(h.answer).toHaveBeenLastCalledWith("t1", "allow");
    await press("Stop access");
    expect(h.answer).toHaveBeenLastCalledWith("t1", "stop");
    expect(buttons()).toEqual(["Let support look"]);
  });
  it.each([
    ["owner", ["Allow", "No"]],
    ["admin", ["Allow", "No"]],
    ["editor", []],
    ["viewer", []],
  ])("★%s reads the question and its reason; only an owner or admin answers it", async (role, want) => {
    h.role = role;
    h.ticket.mockResolvedValue({ ...base, state: "asked", reason: "the three posts" });
    await show(<TicketLook id="t1" ticketNumber="1182" />);
    expect(text()).toContain("the three posts");
    expect(buttons()).toEqual(want);
  });
  it("a done ticket has no invitation", async () => {
    h.ticket.mockResolvedValue({ ticketOpen: false, looks: [], state: "ended" });
    await show(<TicketLook id="t1" ticketNumber="1182" />);
    expect(text()).toBe("");
  });
  it("lists each look, says when one is on now, and says when an answer did not save", async () => {
    h.ticket.mockResolvedValue({ ...base, state: "none", looks: [{ from: "2026-12-29T14:50:00Z", to: null, pages: [] }, { from: "2026-12-29T14:32:00Z", to: "2026-12-29T14:44:00Z", pages: ["Home", "Content"] }] });
    h.answer.mockRejectedValue(new Error("x"));
    await show(<TicketLook id="t1" ticketNumber="1182" />);
    expect(text()).toContain("Support looked at 14:32 to 14:44");
    expect(text()).toContain("Home, Content · nothing was changed");
    expect(text()).toContain("Support is looking now");
    await press("Let support look");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("nothing changed");
  });
  it("the Support page keeps the line with Stop access", async () => {
    h.allowed.mockResolvedValue({ allowed: [{ ticketId: "t1", ticketNumber: "1182", allowedByName: "Priya", allowedAt: "2026-12-29T14:20:00Z", allowedUntil: "2027-01-01T14:20:00Z" }] });
    h.answer.mockResolvedValue({ ...base, state: "refused" });
    await show(<AllowedLooks />);
    await press("Stop access");
    expect(h.answer).toHaveBeenCalledWith("t1", "stop");
  });
});
