// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { aboutText, ticketHref } from "@/lib/support/about";
import { cleanRaiseRequest, OPEN_FEEDBACK_EVENT } from "@/lib/dashboard-events";

/** A "Raise a ticket" link from outside the Console opens the dialog once, then leaves the address bar. */
const h = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.search), usePathname: () => "/dashboard/support", useRouter: () => ({ replace: h.replace }) }));
const { RaiseFromLink } = await import("./_components/raise-from-link");
const { errCopy } = await import("../../claim/wordpress/_components/claim-copy");
const { ClaimBody } = await import("../../claim/wordpress/_components/claim-body");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const asked: unknown[] = [];
const hear = (e: Event) => asked.push((e as CustomEvent).detail);
const render = async () => {
  await act(async () => root.render(<RaiseFromLink />));
  await act(async () => void (await new Promise((r) => setTimeout(r, 5))));
};
beforeEach(() => {
  h.search = "";
  asked.length = 0;
  h.replace.mockReset();
  window.addEventListener(OPEN_FEEDBACK_EVENT, hear);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  window.removeEventListener(OPEN_FEEDBACK_EVENT, hear);
  await act(async () => root.unmount());
});

describe("RaiseFromLink", () => {
  it("does nothing without raise", async () => {
    h.search = "tab=done&about=wp-erase";
    await render();
    expect(asked).toEqual([]);
    expect(h.replace).not.toHaveBeenCalled();
  });

  it("opens once, keeps the other params and drops its own", async () => {
    h.search = "tab=done&raise=bug&about=wp-erase";
    await render();
    await render();
    expect(asked).toEqual([{ kind: "bug", about: "wp-erase" }]);
    expect(h.replace.mock.calls).toEqual([["/dashboard/support?tab=done", { scroll: false }]]);
  });

  it("an unknown kind opens the dialog plain, and words in the address are not carried", async () => {
    h.search = "raise=nonsense&about=Call%20me%20at%20a@b.test";
    await render();
    expect(asked).toEqual([{}]);
  });
});

describe("the about codes", () => {
  it.each(["wp-moved", "wp-reconnect"])("the plugin's %s link has a first line", (code) => {
    expect(aboutText(code)).toMatch(/WordPress site/);
  });

  it("only a listed code has a line", () => {
    expect(aboutText("wp-disconnect")).toContain("disconnected");
    for (const code of [undefined, "", "nope", "constructor", "__proto__"]) expect(aboutText(code)).toBe("");
    expect(cleanRaiseRequest({ about: "x".repeat(31) })).toEqual({});
    expect(ticketHref("wp-claim")).toBe("/dashboard/support?raise=bug&about=wp-claim");
  });

  it("the claim page's refusals carry the link, told by the api's code", () => {
    const copy = errCopy("CLAIM_STORE_HAS_ORDERS", "whatever the api said", { host: "shop.test", orgName: "Silk", hasOtherAccounts: false });
    const html = renderToStaticMarkup(<ClaimBody copy={copy} />);
    expect(html).toContain('href="/dashboard/support?raise=bug&amp;about=wp-claim"');
    expect(html.replace(/<[^>]+>/g, "")).toBe("This site&#x27;s store already has orders, so it can&#x27;t be moved as a new business. Raise a ticket.");
  });
});
