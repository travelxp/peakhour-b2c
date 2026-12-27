// @vitest-environment jsdom
/**
 * A3-12: what the article panel says while the connections list has not been read, and after it failed. (Create's own workspace shows its loading and error screens first, so this is the panel's own
 * answer for a state of the session that says "unknown": never "not connected", and a retry that reads the list again.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/hooks/use-repurpose-quote", () => ({ useRepurposeQuote: () => ({ quote: null, tokens: [], loading: false, unavailable: false }) }));
vi.mock("@/components/console/channel-logo", () => ({ ChannelLogo: () => null }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button> }));
vi.mock("./confirm-box", () => ({ OneVersionConfirm: () => null, RetryButton: () => null }));
vi.mock("./photos-row", () => ({ PhotosRow: () => null }));
vi.mock("./post-check-card", () => ({ PostCheckCard: () => null }));
vi.mock("./version-preview", () => ({ VersionPreview: () => null }));

const { VersionPanel } = await import("./version-panel");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const version = { platform: "wordpress", original: false, state: "draft", text: "Words.", blog: { title: "T", html: "<p>Words.</p>" }, time: "", mediaUrls: [] };
function session(over: Record<string, unknown>) {
  return { busy: "idle", viewerNote: null, problems: () => [], zone: { name: "India" }, blogStates: { wordpress: "unknown" }, blogConnected: [], wp: { data: undefined }, integrationsFailed: false, retryIntegrations: vi.fn(), ...over } as never;
}
const text = () => host.textContent ?? "";

describe("the article panel before the connections list is read", () => {
  it("while it is being read it says so, never 'not connected', and offers no retry", () => {
    act(() => root.render(<VersionPanel s={session({})} v={version as never} bestTime={null} />));
    expect(text()).toContain("Reading whether WordPress is connected");
    expect(text()).not.toContain("not connected");
    expect(host.textContent).not.toContain("Try again");
  });

  it("says nothing about what Needs your OK leaves behind while the site's state is not known", () => {
    const chosen = { ...version, blog: { ...version.blog, publish: { category: "News" } } };
    for (const over of [{}, { integrationsFailed: true }]) {
      act(() => root.render(<VersionPanel s={session(over)} v={chosen as never} bestTime={null} />));
      expect(text()).not.toContain("Only the title and text go with it.");
    }
    act(() => root.render(<VersionPanel s={session({ blogStates: { wordpress: "not_connected" } })} v={chosen as never} bestTime={null} />));
    expect(text()).toContain("Only the title and text go with it.");
  });

  it("when the read failed it says so with Try again, which reads the list again", () => {
    const retryIntegrations = vi.fn();
    act(() => root.render(<VersionPanel s={session({ integrationsFailed: true, retryIntegrations })} v={version as never} bestTime={null} />));
    expect(text()).toContain("Could not read whether WordPress is connected");
    expect(text()).not.toContain("is not connected");
    const retry = [...host.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
    act(() => retry.click());
    expect(retryIntegrations).toHaveBeenCalledTimes(1);
  });
});
