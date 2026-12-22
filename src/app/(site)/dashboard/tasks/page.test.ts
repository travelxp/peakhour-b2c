import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn((to: string) => { throw new Error(`REDIRECT:${to}`); });
vi.mock("next/navigation", () => ({ redirect }));

describe("/dashboard/tasks", () => {
  it("redirects to Activity and keeps the jobId", async () => {
    const { default: Page } = await import("./page");
    await expect(Page({ searchParams: Promise.resolve({ jobId: "abc" }) })).rejects.toThrow("REDIRECT:/dashboard/activity?jobId=abc");
  });
  it("redirects bare when there is no query", async () => {
    const { default: Page } = await import("./page");
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/dashboard/activity");
  });
});
