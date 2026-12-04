import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/components/dashboard/page-shell", () => ({ PageHeader: () => null, PageShell: () => null }));
vi.mock("@/components/inbox/conversations-actions", () => ({ ConversationsActions: () => null }));
vi.mock("@/components/inbox/conversations-body", () => ({ ConversationsBody: () => null }));
vi.mock("@/components/console/page-states", () => ({ LoadingState: () => null }));

const { default: InboxPage } = await import("./page");
const go = (sp: Record<string, string>) => InboxPage({ searchParams: Promise.resolve(sp) });

/** An old `?tab=` address moves to its new home and takes the rest of its query with it. */
describe("the Inbox's old ?tab= links", () => {
  it("leads moves to Leads, keeping the window", async () => {
    await expect(go({ tab: "leads", window: "30d" })).rejects.toThrow("REDIRECT /dashboard/leads?window=30d");
  });
  it("reviews moves to Presence, keeping the selected item", async () => {
    await expect(go({ tab: "reviews", item: "r1" })).rejects.toThrow("REDIRECT /dashboard/presence/reviews?item=r1");
  });
  it("the ask card keeps its hash after the query", async () => {
    await expect(go({ tab: "ask", window: "7d" })).rejects.toThrow("REDIRECT /dashboard/inbox/asks?window=7d#ask-your-inbox");
  });
  it("a bare old tab has no query to carry", async () => {
    await expect(go({ tab: "insights" })).rejects.toThrow("REDIRECT /dashboard/inbox/asks");
  });
  it("Conversations stays on the page", async () => {
    await expect(go({ tab: "conversations" })).resolves.toBeDefined();
  });
});
