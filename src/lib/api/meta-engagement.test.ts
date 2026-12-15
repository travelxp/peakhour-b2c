import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { get, post: vi.fn(), delete: vi.fn() }, ApiError: class extends Error {} }));

import { engagementFor } from "./meta-engagement";

beforeEach(() => get.mockReset());

describe("which Page or account the Comments queue moderates", () => {
  it("is only the Page the business saved, though the login holds more", async () => {
    get.mockResolvedValue({ pages: [{ id: "a", name: "Other" }, { id: "b", name: "Mine" }], activePageId: "b" });
    expect(await engagementFor("facebook").owners()).toEqual([{ id: "b", label: "Mine" }]);
  });
  it("is nothing when no Page was saved", async () => {
    get.mockResolvedValue({ pages: [{ id: "a", name: "Other" }], activePageId: null });
    expect(await engagementFor("facebook").owners()).toEqual([]);
  });
  it("is only the saved Instagram account", async () => {
    get.mockResolvedValue({ accounts: [{ id: "1", username: "other", pageName: "P" }, { id: "2", username: "mine", pageName: "P" }], activeAccountId: "2" });
    expect(await engagementFor("instagram").owners()).toEqual([{ id: "2", label: "@mine" }]);
  });
  it("is nothing when no Instagram account was saved", async () => {
    get.mockResolvedValue({ accounts: [{ id: "1", username: "other", pageName: "P" }], activeAccountId: null });
    expect(await engagementFor("instagram").owners()).toEqual([]);
  });
  it("reads Facebook comment counts and passes the post limit on", async () => {
    get.mockResolvedValue({ posts: [{ id: "p", message: "m", createdTime: "t", commentCount: 3 }] });
    const posts = await engagementFor("facebook").posts("b", 12);
    expect(posts[0]!.commentCount).toBe(3);
    expect(get).toHaveBeenCalledWith(expect.stringContaining("/pages/b/posts"), { limit: "12" });
  });
});
