// @vitest-environment jsdom
/**
 * GM-6: the plan card says who actually started the plan. The Shopify store owner pressing Start plan in the Shopify app is
 * "the store owner", not the Peakhour account's owner the session acts as; every other plan was started in Peakhour.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FIXTURE_RULES } from "@/lib/growth-v2-fixtures";
import type { MandateView, RulesResponse } from "@/lib/api/growth-v2";

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1", name: "Acme Tea" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/growth/rules", useRouter: () => ({ push: vi.fn() }) }));

const { RulesBody } = await import("./rules-screen");
const { startedLine } = await import("@/lib/growth-v2-rules");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

const AT = "2026-12-02T09:00:00Z";
const RENEWS = "2027-12-02T09:00:00Z";
const confirmation = (over: Partial<MandateView["confirmation"]>): MandateView["confirmation"] => ({ at: AT, via: "in_app", renewsAt: RENEWS, ...over });
const rulesWith = (c: MandateView["confirmation"]): RulesResponse => ({ ...FIXTURE_RULES, mandate: { ...FIXTURE_RULES.mandate!, confirmation: c } });

async function render(rules: RulesResponse) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <RulesBody rules={rules} preview={false} />
      </QueryClientProvider>,
    );
  });
}
const text = () => document.body.textContent ?? "";

afterEach(() => {
  qc.clear();
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
});

describe("the plan card's start line", () => {
  it("names the Shopify store owner when that is who pressed Start plan", async () => {
    await render(rulesWith(confirmation({ actor: { kind: "shopify_store_owner", shop: "kala.myshopify.com", name: "Asha Rao", email: "asha@kala.example" } })));
    expect(text()).toContain("Started in Shopify by the store owner, 2 Dec 2026.");
    expect(text()).not.toContain("Started in Peakhour");
    // the card says who in a role, never the person: the name and email are the account owner's to see in the record
    expect(text()).not.toContain("Asha");
    expect(text()).not.toContain("one-time code");
  });

  it.each([
    ["a Peakhour user", confirmation({ actor: { kind: "peakhour_user" } })],
    ["a plan confirmed before the record named anyone", confirmation({})],
  ])("says Started in Peakhour for %s", async (_label, c) => {
    await render(rulesWith(c));
    expect(text()).toContain("Started in Peakhour, 2 Dec 2026.");
    expect(text()).not.toContain("Shopify by the store owner");
  });

  it("keeps saying a one-time code confirmed a plan the link and code confirmed (the actor is for in-app starts)", async () => {
    await render(rulesWith(confirmation({ via: "signed_link_otp" })));
    expect(text()).toContain("Confirmed with a one-time code on 2 Dec 2026.");
    expect(text()).not.toContain("Started in");
  });

  it("an actor kind this page does not know is not called Peakhour", () => {
    const future = { kind: "agency_staff", shop: "x" } as unknown as MandateView["confirmation"]["actor"];
    expect(startedLine(confirmation({ actor: future }))).toBe("Started on 2 Dec 2026. Renews on 2 Dec 2027.");
  });

  it("keeps the renewal date", () => {
    expect(startedLine(confirmation({ actor: { kind: "shopify_store_owner", shop: "k.myshopify.com" } }))).toBe("Started in Shopify by the store owner, 2 Dec 2026. Renews on 2 Dec 2027.");
    expect(startedLine(confirmation({}))).toBe("Started in Peakhour, 2 Dec 2026. Renews on 2 Dec 2027.");
  });
});
