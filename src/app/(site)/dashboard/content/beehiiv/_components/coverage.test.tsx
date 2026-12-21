// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { NewsletterCoverage } from "@/lib/api/newsletter-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let query: { isPending: boolean; isError: boolean; data?: NewsletterCoverage; refetch: () => void } = { isPending: false, isError: false, refetch: () => {} };
const post = vi.fn(async () => ({ _id: "idea1" }));
vi.mock("@/lib/api/newsletter-page", async (orig) => ({ ...(await orig<typeof import("@/lib/api/newsletter-page")>()), useNewsletterCoverage: () => query }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => null }));
vi.mock("@/lib/api", () => ({ api: { post: (...a: unknown[]) => (post as unknown as (...x: unknown[]) => unknown)(...a) } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { WhatYouCover } from "./coverage";

const data = (over: Partial<NewsletterCoverage> = {}): NewsletterCoverage => ({
  read: 22,
  topics: [
    { key: "recipes", name: "Recipes", issues: 11, share: "most of the issue", gap: false },
    { key: "kitchen_tips", name: "Kitchen Tips", issues: 0, share: null, gap: true },
  ],
  readers: [{ key: "cafes", name: "Cafes", issues: 0, share: null, gap: true }],
  words: [{ word: "cardamom", issues: 12 }],
  bestAds: { count: 6, issues: [{ id: "i1", title: "Cardamom: the harvest issue", adRating: 8 }] },
  writeNext: [{ title: "Kitchen Tips", reason: "No issue covers it" }],
  ...over,
});

const mounted: Array<{ host: HTMLDivElement; root: Root }> = [];
function mount() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ host, root });
  act(() => root.render(<QueryClientProvider client={new QueryClient()}><WhatYouCover /></QueryClientProvider>));
  return host;
}
beforeEach(() => {
  query = { isPending: false, isError: false, data: data(), refetch: () => {} };
  post.mockClear();
});
afterEach(() => {
  for (const m of mounted.splice(0)) {
    act(() => m.root.unmount());
    m.host.remove();
  }
});

describe("What you cover", () => {
  it("shows topics with their issue counts and a gap as None", () => {
    const host = mount();
    expect(host.textContent).toContain("Recipes");
    expect(host.textContent).toContain("most of the issue");
    expect(host.textContent).toMatch(/Kitchen Tips.*gap.*None/);
    expect(host.textContent).toContain("An issue can cover more than one topic.");
  });

  it("★a failed read is an error, not 'nothing to show'", () => {
    query = { isPending: false, isError: true, data: undefined, refetch: () => {} };
    const host = mount();
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(host.textContent).not.toContain("Nothing to show yet");
  });

  it("before anything is read, says to read first", () => {
    query = { ...query, data: data({ read: 0 }) };
    expect(mount().textContent).toContain("Read your issues first, then your topics and readers show here.");
  });

  it("Add to Plan is free, adds one idea of your own with the reason, then says it is in Plan", async () => {
    const host = mount();
    const add = Array.from(host.querySelectorAll("button")).find((b) => b.textContent?.includes("Add to Plan"))!;
    expect(add.textContent).toContain("free");
    await act(async () => add.click());
    expect(post).toHaveBeenCalledWith("/v1/content/ideas", { title: "Kitchen Tips", description: "No issue covers it", contentType: "newsletter" });
    expect(host.textContent).toContain("In Plan");
  });
});
