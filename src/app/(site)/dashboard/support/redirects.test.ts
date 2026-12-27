import { describe, expect, it, vi } from "vitest";

/** The old ticket addresses are real pages that send people on, so a saved link or an email from before still works. */
const go = vi.hoisted(() => ({ to: [] as string[] }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    go.to.push(to);
    throw new Error("NEXT_REDIRECT");
  },
}));

async function visit(run: () => unknown): Promise<string> {
  go.to.length = 0;
  try {
    await run();
  } catch {
    // redirect() throws to stop rendering
  }
  return go.to[0]!;
}

describe("old ticket addresses", () => {
  it("Settings > Support tickets opens Support, with the ticket and the filter", async () => {
    const { default: Page } = await import("../settings/tickets/page");
    expect(await visit(() => Page({ searchParams: Promise.resolve({ item: "abc", status: "done" }) }))).toBe("/dashboard/support?ticket=abc&tab=done");
    expect(await visit(() => Page({ searchParams: Promise.resolve({}) }))).toBe("/dashboard/support");
  });
  it("Settings > Tickets from customers opens Support, not a staff page", async () => {
    const list = (await import("../settings/feedback-admin/page")).default;
    const one = (await import("../settings/feedback-admin/[id]/page")).default;
    expect(await visit(() => list())).toBe("/dashboard/support");
    expect(await visit(() => one({ params: Promise.resolve({ id: "t1" }) }))).toBe("/dashboard/support?ticket=t1");
  });
});
