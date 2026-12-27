// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { UIMessage } from "ai";
import { installDomStubs, mount, type Mounted } from "./__tests__/dom";

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: "admin" }], switchBusiness: vi.fn() }) }));
vi.mock("@/lib/api", () => {
  class ApiError extends Error {
    constructor(public code: string, message: string, public status: number) {
      super(message);
    }
  }
  return { api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }, ApiError, API_BASE_URL: "https://api.test" };
});
vi.mock("@/hooks/use-credits", () => ({ useCreditsRateCard: () => ({ data: undefined, isPending: false, isError: true, fetchStatus: "idle" }) }));

await import("./ask-markdown");
const { MessageView, actionsOf } = await import("./ask-message");

let m: Mounted;
beforeAll(installDomStubs);
afterEach(() => m?.unmount());

const msg = (parts: unknown[]): UIMessage => ({ id: "m1", role: "assistant", parts }) as UIMessage;
const text = (t: string) => ({ type: "text", text: t });
const tool = (name: string, output: unknown) => ({ type: `tool-${name}`, state: "output-available", output });
const base = { isLast: true, busy: false };

const KAYA = {
  label: "Reading your product listings",
  data: { weakestListings: [{ title: "Kaya Studio Console Table", gaps: ["thin_description"] }] },
  source: { label: "Catalog", href: "/dashboard/commerce/catalog" },
  actions: [
    { label: "Fix description with AI", href: "/dashboard/commerce/products?item=p1&fix=details", about: "Kaya Studio Console Table" },
    { label: "Open product", href: "/dashboard/commerce/products?item=p1", about: "Kaya Studio Console Table" },
    { label: "Sneaky", href: "https://evil.example/x" },
  ],
};

describe("Ask answer action buttons", () => {
  it("draws a button per allowed action under the answer, as links with a clear name, and drops one that fails the allowlist", async () => {
    m = await mount(<MessageView {...base} message={msg([tool("listing_quality", KAYA), text("Kaya Studio Console Table needs a better description.")])} />);
    const list = m.container.querySelector('[data-slot="ask-action-buttons"]')!;
    const links = [...list.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/dashboard/commerce/products?item=p1&fix=details", "/dashboard/commerce/products?item=p1"]);
    expect(links[0]!.getAttribute("aria-label")).toBe("Fix description with AI: Kaya Studio Console Table");
    expect(links[0]!.textContent).toContain("Fix description with AI");
    expect(m.container.innerHTML).not.toContain("evil.example");
  });
  it("works on a reopened thread: the actions are read from the stored tool output alone", () => {
    const parts = [tool("listing_quality", KAYA), text("x")] as never;
    expect(actionsOf(parts).map((a) => a.label)).toEqual(["Fix description with AI", "Open product"]);
  });
  it("no actions, no list; and a user message never shows one", async () => {
    m = await mount(<MessageView {...base} message={msg([tool("a", { label: "L", data: {}, source: { label: "S", href: "/dashboard" } }), text("done")])} />);
    expect(m.container.querySelector('[data-slot="ask-action-buttons"]')).toBeNull();
  });
});

describe("Ask markdown safety net", () => {
  it("renders a Console path the model wrote as a link, not as words to type", async () => {
    m = await mount(<MessageView {...base} message={msg([text("Open the Catalog page: **/dashboard/commerce/catalog** and `/dashboard/inbox` stays code. See [Inbox](/dashboard/inbox).")])} />);
    await new Promise((r) => setTimeout(r, 50));
    const hrefs = [...m.container.querySelectorAll('[data-slot="ask-markdown"] a')].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/dashboard/commerce/catalog");
    expect(hrefs.filter((h) => h === "/dashboard/inbox")).toHaveLength(1);
  });
  const hrefsOf = async (md: string) => {
    m = await mount(<MessageView {...base} message={msg([text(md)])} />);
    await new Promise((r) => setTimeout(r, 50));
    const root = m.container.querySelector('[data-slot="ask-markdown"]')!;
    return { root, hrefs: [...root.querySelectorAll("a")].map((a) => a.getAttribute("href")) };
  };
  it("leaves paths inside link text, link destinations, inline code and fences alone", async () => {
    const md = [
      "[go to /dashboard/inbox](/dashboard/leads)",
      "",
      "`/dashboard/inbox`",
      "",
      "~~~",
      "/dashboard/inbox",
      "~~~",
      "",
      "    /dashboard/leads",
      "",
      "```",
      "/dashboard/calendar",
    ].join("\n");
    const { root, hrefs } = await hrefsOf(md);
    expect(hrefs).toEqual(["/dashboard/leads"]);
    expect(root.querySelectorAll("code").length).toBeGreaterThanOrEqual(3);
  });
  it("stops the link before trailing . : ~ and links only allowlisted paths", async () => {
    const { hrefs } = await hrefsOf("Open /dashboard/inbox. Then /dashboard/leads: and /dashboard/calendar~ but not /dashboard/settings/danger or /dashboard/billing.");
    expect(hrefs).toEqual(["/dashboard/inbox", "/dashboard/leads", "/dashboard/calendar"]);
  });
  it("does not link a path with a disallowed query (phone-number-like item)", async () => {
    const { hrefs } = await hrefsOf("See /dashboard/inbox?item=whatsapp:1055:919876543210 now.");
    expect(hrefs).toEqual([]);
  });
});
