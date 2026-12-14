// @vitest-environment jsdom
/** Content > Comments: Hide, Unhide and Delete on a Facebook/Instagram comment, next to Reply. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const eng = vi.hoisted(() => ({
  owners: vi.fn(), posts: vi.fn(), comments: vi.fn(), reply: vi.fn(), hide: vi.fn(), remove: vi.fn(),
}));
const auth = vi.hoisted(() => ({ role: "owner" as string }));
vi.mock("@/lib/api/meta-engagement", () => ({ engagementFor: () => eng }));
vi.mock("@/lib/api/linkedin-content", () => ({ linkedInContentApi: {} }));
vi.mock("@/lib/api/x", () => ({ xApi: {} }));
vi.mock("@/hooks/use-home-summary", () => ({ useHomeSummary: () => ({ data: { channels: [{ key: "facebook", health: "ok" }] }, isError: false }) }));
vi.mock("@/lib/content-console", () => ({ contentChannelKey: (k: string) => k, consolePriceOf: () => 0 }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => null }));
vi.mock("../linkedin/_components/composer-identity", () => ({ useLinkedInIdentity: () => ({ data: null }) }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o1" }, orgs: [{ _id: "o1", role: auth.role }] }) }));
vi.mock("@/components/console/channel-logo", () => ({ ChannelLogo: () => null }));
vi.mock("@/components/console/price-button", () => ({ PriceButton: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/dashboard/content/comments", useRouter: () => ({ replace: vi.fn() }) }));

import ContentCommentsPage from "./page";

const comment = (over: Record<string, unknown> = {}) => ({ id: "c1", text: "Love it", createdTime: "2026-12-01T10:00:00Z", authorName: "Asha", isHidden: false, likeCount: 0, canHide: true, canRemove: true, replies: [], repliesCursor: null, ...over });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  auth.role = "owner";
  Object.values(eng).forEach((f) => f.mockReset());
  eng.owners.mockResolvedValue([{ id: "pg1", label: "Page" }]);
  eng.posts.mockResolvedValue([{ id: "p1", text: "Post", createdTime: "2026-12-01", commentCount: 1 }]);
  eng.comments.mockResolvedValue({ comments: [comment()], nextCursor: null });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><ContentCommentsPage /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const btn = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
const click = async (b: HTMLElement) => { await act(async () => { b.click(); await new Promise((r) => setTimeout(r, 20)); }); };

describe("moderating a Facebook comment from the Comments queue", () => {
  it("shows Hide, Delete and the permission they use", async () => {
    await mount();
    expect(btn("Hide comment")).toBeTruthy();
    expect(btn("Delete comment")).toBeTruthy();
    expect(host.textContent).toContain("pages_manage_engagement");
  });

  it("hides at once, before the api answers, and offers Unhide", async () => {
    eng.hide.mockReturnValue(new Promise(() => {}));
    await mount();
    await click(btn("Hide comment")!);
    expect(eng.hide).toHaveBeenCalledWith("pg1", "p1", "c1", true);
    expect(btn("Unhide comment")).toBeTruthy();
  });

  it("puts the comment back when the hide is refused", async () => {
    eng.hide.mockRejectedValue(new Error("no"));
    await mount();
    await click(btn("Hide comment")!);
    expect(btn("Hide comment")).toBeTruthy();
    expect(host.textContent).toContain("That change was not saved");
  });

  it("asks before deleting, and deletes only after the confirm", async () => {
    eng.remove.mockResolvedValue({ deleted: true });
    await mount();
    await click(btn("Delete comment")!);
    expect(document.body.textContent).toContain("Delete this comment?");
    expect(eng.remove).not.toHaveBeenCalled();
    const confirm = [...document.querySelectorAll("[data-slot=confirm-action] button")].find((b) => b.textContent === "Delete comment") as HTMLElement;
    await click(confirm);
    expect(eng.remove).toHaveBeenCalledWith("pg1", "p1", "c1");
    expect(host.textContent).toContain("No comments waiting");
  });

  it("gives a member who is not an owner or admin no Hide or Delete", async () => {
    auth.role = "viewer";
    await mount();
    expect(btn("Hide comment")).toBeUndefined();
    expect(btn("Delete comment")).toBeUndefined();
    expect(host.textContent).toContain("Only an owner or admin");
  });
});
