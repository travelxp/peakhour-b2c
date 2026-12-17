// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

/** X keeps its Mentions list on the page, closed, until Comments can send an X reply; the waiting line's link (#x-mentions) opens it. */
vi.mock("@/components/content/channel-overview-page", () => ({ ChannelOverviewPage: ({ extra, commentsLink }: { extra: React.ReactNode; commentsLink: { href: string; label: string } }) => <div><a href={commentsLink.href}>{commentsLink.label}</a>{extra}</div> }));
vi.mock("@/components/integrations/x-posting-card", () => ({ XPostingCard: () => null }));
vi.mock("@/components/integrations/oauth-connect-result", () => ({ OAuthConnectResult: () => null }));
vi.mock("./_components/mentions-list", () => ({ MentionsList: () => <div data-testid="mentions" /> }));
const { default: XPage } = await import("./page");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { window.location.hash = ""; host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); window.location.hash = ""; });

describe("the X page's Mentions block", () => {
  it("is closed and loads nothing until opened; the waiting line's link opens it", async () => {
    await act(async () => root.render(<XPage />));
    const d = host.querySelector("details#x-mentions") as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(host.querySelector('[data-testid="mentions"]')).toBeNull();
    expect(host.querySelector('a[href="#x-mentions"]')?.textContent).toBe("Mentions on X");
    await act(async () => { window.location.hash = "#x-mentions"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(d.open).toBe(true);
    expect(host.querySelector('[data-testid="mentions"]')).not.toBeNull();
  });
});
