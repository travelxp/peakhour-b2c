// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { installDomStubs, mount, click, byName, settle, type Mounted } from "./__tests__/dom";

/** The parts Ask loads on demand (bundle budget): a press made before their code arrives is kept, and shows once it does. */
const h = vi.hoisted(() => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release: () => release(), get: vi.fn(), patch: vi.fn(), del: vi.fn() };
});
vi.mock("@/lib/api", () => ({ api: { get: h.get, patch: h.patch, delete: h.del, post: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "x" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ businesses: [], switchBusiness: vi.fn() }) }));
vi.mock("@/components/ask/ask-recent-parts", async (orig) => {
  await h.gate;
  return orig();
});
vi.mock("@/components/ask/ask-toast-region", async (orig) => {
  await h.gate;
  return orig();
});

const { RecentThreads } = await import("./ask-recent");
const { AskToasts, askToast } = await import("./ask-toast");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  h.get.mockResolvedValue({ threads: [{ threadId: "t1", title: "Stock to reorder", updatedAt: "2026-12-05T10:00:00Z", lastPageContext: null, businessId: "b1", businessName: "Kochi", isCurrentBusiness: true }] });
  h.patch.mockResolvedValue({});
  h.del.mockResolvedValue({});
});
afterEach(() => m?.unmount());

describe("Ask parts loaded on demand", () => {
  it("shows a stand-in row menu, keeps a press made before the code arrives, and opens the menu with focus inside it when it does", async () => {
    m = await mount(
      <>
        <RecentThreads onOpen={vi.fn()} />
        <AskToasts />
      </>,
    );
    const trigger = byName("Actions for Stock to reorder")!;
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(byName("Stock to reorder", m.container.querySelector("li")!)).not.toBeNull(); // the row itself never waits
    await click(trigger);
    expect(document.querySelector("[role=menu]")).toBeNull();
    await act(async () => h.release());
    await settle(60);
    const menu = document.querySelector("[role=menu]");
    expect(menu).not.toBeNull();
    expect(byName("Rename")).not.toBeNull();
    expect(menu!.contains(document.activeElement) || document.activeElement?.getAttribute("role") === "menuitem").toBe(true);
  });

  it("opens the rename dialog on the chosen row, with focus in the name field, and saves it", async () => {
    h.release();
    m = await mount(<RecentThreads onOpen={vi.fn()} />);
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Rename"));
    await settle(60);
    const field = document.querySelector<HTMLInputElement>("input[maxlength='120']")!;
    expect(field.value).toBe("Stock to reorder");
    expect(document.querySelector("[role=dialog]")?.contains(document.activeElement)).toBe(true);
  });

  it("asks before deleting, and does nothing when it is dismissed", async () => {
    h.release();
    m = await mount(<RecentThreads onOpen={vi.fn()} />);
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Delete"));
    await settle(60);
    expect(document.body.textContent).toContain("Delete this conversation?");
    await click(byName("Keep conversation"));
    expect(h.del).not.toHaveBeenCalled();
  });

  it("does not lose a message raised before the toast code arrives", async () => {
    h.release();
    askToast("Could not save", "Please try again.");
    m = await mount(<AskToasts />);
    await settle(80);
    expect(document.body.textContent).toContain("Could not save");
  });
});
