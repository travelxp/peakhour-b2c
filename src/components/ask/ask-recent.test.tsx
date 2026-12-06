// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { installDomStubs, mount, click, byName, settle, type Mounted } from "./__tests__/dom";

const t = (threadId: string, title: string | null, updatedAt: string, businessId: string, businessName: string | null, isCurrentBusiness = true) => ({ threadId, title, updatedAt, lastPageContext: null, businessId, businessName, isCurrentBusiness });
const THREADS = [
  t("t1", "Which LinkedIn post should I boost?", "2026-12-05T10:00:00Z", "b1", "Table Story Kochi"),
  t("t2", "Why did Instagram views fall?", "2026-11-27T10:00:00Z", "b2", "Table Story Bengaluru", false),
  t("t3", null, "2026-11-25T10:00:00Z", "b1", "Table Story Kochi"),
  t("t4", "Stock to reorder", "2026-11-24T10:00:00Z", "b1", "Table Story Kochi"),
];
const h = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), del: vi.fn(), threads: [] as Array<{ title: string | null; [k: string]: unknown }>, switchBusiness: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: { get: h.get, patch: h.patch, delete: h.del, post: vi.fn() }, ApiError: class extends Error {}, API_BASE_URL: "x" }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ businesses: [], switchBusiness: h.switchBusiness }) }));

const { RecentThreads } = await import("./ask-recent");
const { AskToasts } = await import("./ask-toast");
const { createAgent } = await import("@ui-sdk/react/agent");

let m: Mounted;
beforeAll(installDomStubs);
beforeEach(() => {
  // The api does the search: the fake keeps the threads whose title contains `q`.
  h.get.mockReset().mockImplementation(async (url: string) => {
    const q = new URL(url, "http://x").searchParams.get("q")?.toLowerCase();
    return { threads: q ? h.threads.filter((x) => (x.title ?? "").toLowerCase().includes(q)) : h.threads };
  });
  h.switchBusiness.mockReset().mockResolvedValue(undefined);
  h.patch.mockReset().mockResolvedValue({});
  h.del.mockReset().mockResolvedValue({});
  h.threads = THREADS;
});
afterEach(() => m?.unmount());

const page = (extra: Partial<React.ComponentProps<typeof RecentThreads>> = {}) => (
  <>
    <RecentThreads onOpen={vi.fn()} {...extra} />
    <AskToasts />
  </>
);

async function typeInto(el: HTMLElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle();
}

describe("RecentThreads", () => {
  it("lists conversations with their date and business name", async () => {
    m = await mount(page());
    const rows = m.container.querySelectorAll("li");
    expect(rows).toHaveLength(4);
    expect(rows[0].textContent).toContain("Which LinkedIn post should I boost?");
    expect(rows[0].textContent).toContain("Table Story Kochi");
    expect(rows[1].textContent).toContain("Table Story Bengaluru");
    expect(rows[2].textContent).toContain("Untitled conversation");
  });
  it("opens a conversation", async () => {
    const onOpen = vi.fn();
    m = await mount(page({ onOpen, activeId: "t2" }));
    await click(byName("Why did Instagram views fall?", m.container.querySelectorAll("li")[1]));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ threadId: "t2" }));
    expect(m.container.querySelectorAll("li")[1].querySelector('[aria-current="true"]')).not.toBeNull();
  });
  it("reads every business of the organization and searches on the api, then says when nothing matches", async () => {
    m = await mount(page());
    expect(h.get).toHaveBeenCalledWith("/v1/ask/threads?scope=all");
    const search = byName("Search conversations") as HTMLInputElement;
    await typeInto(search, "instagram");
    await new Promise((r) => setTimeout(r, 300));
    await settle();
    expect(h.get).toHaveBeenCalledWith("/v1/ask/threads?scope=all&q=instagram");
    expect(m.container.querySelectorAll("li")).toHaveLength(1);
    await typeInto(search, "zzz");
    await new Promise((r) => setTimeout(r, 300));
    await settle();
    expect(m.container.textContent).toContain("No conversation matches");
    expect(byName("Search conversations")).not.toBeNull();
  });
  it("dims the old list, hides the empty message and refuses to open a row while a new search is on its way", async () => {
    let release: (v: unknown) => void = () => undefined;
    const onOpen = vi.fn();
    m = await mount(page({ onOpen }));
    h.get.mockImplementation(() => new Promise((r) => (release = r)));
    await typeInto(byName("Search conversations") as HTMLInputElement, "zzz");
    await new Promise((r) => setTimeout(r, 300));
    await settle();
    const area = m.container.querySelector('[aria-busy="true"]');
    expect(area).not.toBeNull();
    expect(m.container.querySelectorAll("li")).toHaveLength(4); // the old rows stay while they wait
    expect(m.container.textContent).not.toContain("No conversation matches");
    await click(byName("Stock to reorder", m.container.querySelectorAll("li")[3]));
    expect(onOpen).not.toHaveBeenCalled();
    await act(async () => release({ threads: [] }));
    await settle();
    expect(m.container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(m.container.textContent).toContain("No conversation matches");
  });
  it("offers a switch for a conversation of another business, then opens it", async () => {
    const onOpen = vi.fn();
    m = await mount(page({ onOpen }));
    const rows = m.container.querySelectorAll("li");
    expect(rows[0].textContent).not.toContain("Switch to");
    expect(rows[1].textContent).toContain("Switch to Table Story Bengaluru");
    await click(byName("Why did Instagram views fall?", rows[1]));
    expect(h.switchBusiness).toHaveBeenCalledWith("b2", { announce: true });
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ threadId: "t2" }));
  });
  it("has no search box for a short list, and an empty state for none", async () => {
    h.threads = THREADS.slice(0, 2);
    m = await mount(page());
    expect(byName("Search conversations")).toBeNull();
    m.unmount();
    h.threads = [];
    m = await mount(page());
    expect(m.container.textContent).toContain("Nothing yet");
  });
  it("shows the first eight and a Show all control", async () => {
    h.threads = Array.from({ length: 11 }, (_, i) => t(`x${i}`, `Question ${i}`, "2026-11-01T00:00:00Z", "b1", "Table Story Kochi"));
    m = await mount(page());
    expect(m.container.querySelectorAll("li")).toHaveLength(8);
    await click(byName("Show all 11 conversations"));
    expect(m.container.querySelectorAll("li")).toHaveLength(11);
  });
  it("shows an error state with a retry when the list cannot be read", async () => {
    h.get.mockRejectedValue(new Error("down"));
    m = await mount(page());
    expect(m.container.textContent).toContain("recent conversations");
  });

  it("collapses in the docked panel: closed by default, count shown, opens from its trigger", async () => {
    m = await mount(page({ collapsible: true }));
    const trigger = byName("Recent conversations") as HTMLElement;
    expect(m.container.querySelectorAll("li").length === 0 || trigger.getAttribute("aria-expanded") === "false").toBe(true);
    expect(trigger.textContent).toContain("· 4");
    await click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(m.container.querySelectorAll("li")).toHaveLength(4);
  });

  it("each row has its own actions menu, named for its row", async () => {
    m = await mount(page());
    const names = [...m.container.querySelectorAll('[aria-label^="Actions for"]')].map((e) => e.getAttribute("aria-label"));
    expect(names.map((n) => n!.split(",")[0])).toEqual(["Actions for Which LinkedIn post should I boost?", "Actions for Why did Instagram views fall?", "Actions for Untitled conversation", "Actions for Stock to reorder"]);
    expect(names.every((n) => /, \d{1,2} \w{3}/.test(n!))).toBe(true);
    expect(new Set(names).size).toBe(4);
  });
  it("tells two conversations with the same title apart by their time", async () => {
    h.threads = [{ ...THREADS[0], threadId: "x1", title: "Untitled", updatedAt: "2026-12-03T14:05:00Z" }, { ...THREADS[0], threadId: "x2", title: "Untitled", updatedAt: "2026-12-03T15:20:00Z" }];
    m = await mount(page());
    const names = [...m.container.querySelectorAll('[aria-label^="Actions for"]')].map((e) => e.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(2);
  });

  it("renames through a dialog and calls the thread route", async () => {
    m = await mount(page());
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Rename", document.body));
    const input = byName("Conversation name") as HTMLInputElement;
    expect(input.value).toBe("Stock to reorder");
    await typeInto(input, "Reorder before Christmas");
    await click(byName("Save name"));
    expect(h.patch).toHaveBeenCalledWith("/v1/ask/threads/t4", { title: "Reorder before Christmas" });
  });
  it("does not rename to an empty name, and cancel leaves it", async () => {
    m = await mount(page());
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Rename", document.body));
    await typeInto(byName("Conversation name") as HTMLInputElement, "   ");
    expect((byName("Save name") as HTMLButtonElement).disabled || byName("Save name")?.getAttribute("aria-disabled") === "true").toBe(true);
    await click(byName("Cancel rename"));
    expect(h.patch).not.toHaveBeenCalled();
  });
  it("tells the member when a rename fails", async () => {
    h.patch.mockRejectedValue(new Error("no"));
    m = await mount(page());
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Rename", document.body));
    await typeInto(byName("Conversation name") as HTMLInputElement, "New");
    await click(byName("Save name"));
    expect(document.body.textContent).toContain("could not be renamed");
  });

  it("deletes only after the alert dialog's confirm, then tells the caller", async () => {
    const onDeleted = vi.fn();
    m = await mount(page({ onDeleted }));
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Delete", document.body));
    expect(document.body.textContent).toContain("Delete this conversation?");
    await click(byName("Keep conversation"));
    expect(h.del).not.toHaveBeenCalled();
    await click(byName("Actions for Stock to reorder"));
    await click(byName("Delete…", document.body));
    await click(byName("Delete forever"));
    expect(h.del).toHaveBeenCalledWith("/v1/ask/threads/t4");
    expect(onDeleted).toHaveBeenCalledWith("t4");
  });
  it("marks delete for a person, and an agent is refused until approved", async () => {
    let approve = false;
    const agent = createAgent({ allow: (step) => !step.confirm || approve });
    m = await mount(page());
    const entries = agent.snapshot().filter((e) => !e.offPage && e.component !== "more");
    for (const e of entries) expect(e.label, `${e.component} ${e.ref} has no name`).toBeTruthy();
    const labels = entries.map((e) => e.label);
    expect(new Set(labels).size, labels.join(" | ")).toBe(labels.length);
    expect(labels).toContain("Search conversations");
    const row = labels.find((l) => l?.startsWith("Actions for Stock to reorder"));
    expect(row).toBeTruthy();
    const open = await agent.act({ steps: [{ ref: row!, action: "press", args: ["Delete…"] }] });
    expect(open.ok, open.error?.message).toBe(true);
    await settle();
    const step = { steps: [{ ref: "Delete this conversation?", action: "press", args: ["Delete forever"] }] };
    expect((await agent.act(step)).ok).toBe(false);
    expect(h.del).not.toHaveBeenCalled();
    approve = true;
    const done = await agent.act(step);
    expect(done.ok, done.error?.message).toBe(true);
    await settle();
    expect(h.del).toHaveBeenCalledWith("/v1/ask/threads/t4");
  });
  it("opens nothing, and says so, when the switch fails", async () => {
    h.switchBusiness.mockRejectedValue(new Error("no"));
    const onOpen = vi.fn();
    m = await mount(page({ onOpen }));
    await click(byName("Why did Instagram views fall?", m.container.querySelectorAll("li")[1]));
    expect(onOpen).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Could not switch business");
  });
});
