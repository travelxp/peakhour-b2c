// @vitest-environment jsdom
/** A lead made from a comment links back to it, with the comment's own status; an item made from nothing shows nothing. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const byItem = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/comments", () => ({ commentsApi: { byItem } }));
vi.mock("next/link", () => ({ default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
import { CommentLink } from "./comment-link";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
const show = async (id: string) => {
  await act(async () => { root.render(<QueryClientProvider client={new QueryClient()}><CommentLink itemId={id} /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};

describe("the link from a lead back to its comment", () => {
  it("says which app, where the comment stands, and opens that comment", async () => {
    byItem.mockResolvedValue({ links: [{ inboxId: "i1", channel: "instagram", commentKey: "17_9", state: "answered" }] });
    await show("i1");
    expect(host.textContent).toContain("From a comment on Instagram · answered");
    expect(decodeURIComponent(host.querySelector("a")!.getAttribute("href")!)).toBe("/dashboard/content/comments?tab=ans&channel=instagram&item=instagram:17_9");
  });
  it("says waiting for a reply while the comment is open", async () => {
    byItem.mockResolvedValue({ links: [{ inboxId: "i1", channel: "facebook", commentKey: "9_5" }] });
    await show("i1");
    expect(host.textContent).toContain("waiting for a reply");
    expect(host.querySelector("a")!.getAttribute("href")).toContain("tab=need");
  });
  it("shows nothing for an item that was not made from a comment, or when the lookup fails", async () => {
    byItem.mockResolvedValue({ links: [] });
    await show("i2");
    expect(host.textContent).toBe("");
    byItem.mockRejectedValue(new Error("x"));
    await show("i3");
    expect(host.textContent).toBe("");
  });
});
