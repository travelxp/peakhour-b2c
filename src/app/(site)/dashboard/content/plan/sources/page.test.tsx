// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({
  source: null as string | null,
  add: null as string | null,
  rows: [] as unknown[],
  fail: false,
  hold: null as Promise<void> | null,
  status: 0,
  canEdit: true,
  cost: { state: "priced", peaks: 22, upTo: false } as { state: string; peaks?: number; upTo?: boolean },
  recommend: vi.fn(async () => ({ recommendations: [] as unknown[], competitorSummary: "" })),
  patch: vi.fn(async () => ({ _id: "x", updated: 1 })),
  fix: vi.fn(async () => ({})),
  create: vi.fn(async () => ({ _id: "n" })),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => ({ get: (k: string) => (k === "source" ? h.source : k === "add" ? h.add : null) }),
  usePathname: () => "/dashboard/content/plan/sources",
  useRouter: () => ({ replace: () => {}, push: () => {} }),
}));
// the list's filter lives in the URL in the app; here it is plain state so the test can follow it
vi.mock("@/hooks/use-url-param", async () => {
  const { useState } = await import("react");
  return { useUrlParam: (_n: string, fallback: string) => useState(fallback) };
});
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleAbilities: () => ({ canEdit: h.canEdit, canManage: h.canEdit }), useRoleNote: () => null }));
vi.mock("@/components/dashboard/page-intro", () => ({ PageIntro: () => null }));
vi.mock("../_components/plan-tabs", () => ({ PlanTabs: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/components/upgrade/feature-gate", () => ({ FeatureGate: ({ children }: { children: unknown }) => <>{children as never}</> }));
vi.mock("@/components/upgrade/upgrade-button", () => ({ UpgradeButton: () => null }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => h.cost, ActionCost: () => null }));
vi.mock("./api", () => ({
  listSources: async () => {
    if (h.hold) await h.hold;
    if (h.fail) throw h.status ? new (await import("@/lib/api")).ApiError("E", "no", h.status) : new Error("down");
    return { rows: h.rows, total: h.rows.length };
  },
  getCitations: async () => ({ count: 14, windowDays: 30, since: "", asOf: "" }),
  patchSource: (...a: unknown[]) => (h.patch as (...x: unknown[]) => unknown)(...a),
  applySourceFix: (...a: unknown[]) => (h.fix as (...x: unknown[]) => unknown)(...a),
  createSource: (...a: unknown[]) => (h.create as (...x: unknown[]) => unknown)(...a),
  recommendSourcesFromCompetitor: (...a: unknown[]) => (h.recommend as (...x: unknown[]) => unknown)(...a),
}));

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
const scroll = vi.fn();
const NOW = new Date().toISOString();

const row = (id: string, over: Record<string, unknown> = {}) => ({
  _id: id, orgId: "o", businessId: "b", type: "website", identifier: `https://${id}.example/`, displayName: `Source ${id}`, origin: "user_suggested",
  status: "active", trustScore: 0.8, fetchFrequency: "daily", usageCount: 2, lastSuccessfulFetchAt: NOW, role: "own", readable: true, ...over,
});
const stopped = row("coorg", {
  displayName: "Coorg Growers' Journal", status: "inactive", inactiveReason: "fetch_failing", role: "news",
  fetchIssue: { kind: "not_found", message: "404", firstSeenAt: "2026-11-24T08:00:00Z", suggestedFix: { kind: "replace_url", value: "https://coorggrowers.example/news", reason: "moved" } },
});

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = scroll;
  scroll.mockClear();
  h.patch.mockClear();
  h.fix.mockClear();
  h.create.mockClear();
  h.source = null;
  h.add = null;
  h.fail = false;
  h.hold = null;
  h.canEdit = true;
  h.cost = { state: "priced", peaks: 22, upTo: false };
  h.recommend.mockClear();
  h.fail = false;
  h.status = 0;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <Page />
      </QueryClientProvider>,
    );
  });
  await vi.waitFor(() => expect(container.querySelector("[data-slot=loading-state]")).toBeNull());
  await act(async () => {});
}
const text = () => container.textContent ?? "";
const button = (name: string) =>
  Array.from(container.querySelectorAll("button")).find((b) => {
    const label = (b.getAttribute("aria-label") ?? b.textContent ?? "").trim();
    // a filter chip reads "Turned down1": its count is part of the text
    return label === name || (b.getAttribute("aria-pressed") !== null && /^\D+\d+$/.test(label) && label.replace(/\d+$/, "") === name);
  }) as HTMLButtonElement | undefined;
const press = async (name: string) => {
  const b = button(name);
  expect(b, `button ${name}`).toBeTruthy();
  await act(async () => b!.click());
  await act(async () => {});
};

// ★the clock is pinned to 2026: a December 2026 day gains its year once 2027 starts, which is right in the app and failed these fixed-date expectations on 1 Jan 2027
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-26T10:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("Plan > Sources", () => {
  it("★a failed load is an error with Try again, never 'no sources yet'", async () => {
    h.fail = true;
    await mount();
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Couldn't load your sources. Check your connection and try again.");
    expect(text()).not.toContain("No sources of your own yet");
    expect(button("Try again")).toBeTruthy();
  });

  it("no sources at all is the empty state with Add a source", async () => {
    h.rows = [];
    await mount();
    expect(text()).toContain("No sources of your own yet");
    expect(container.querySelector("#add-source-text")).not.toBeNull();
  });

  it("★a stopped source leads the page with its fix on the button, and the button applies it", async () => {
    h.rows = [row("a"), stopped];
    await mount();
    const needs = container.querySelector("[aria-labelledby=needs-you-title]")!;
    expect(needs.textContent).toContain("Coorg Growers' Journal has stopped working");
    expect(needs.textContent).toContain("We couldn't reach it since 24 Nov, so we paused it. The site moved to a new address: coorggrowers.example/news");
    await press("Use the new address for Coorg Growers' Journal");
    expect(h.fix).toHaveBeenCalledWith("coorg");
    await press("Try Coorg Growers' Journal again");
    expect(h.patch).toHaveBeenCalledWith("coorg", { status: "active" });
  });

  it("★In use is grouped into News and Your own words; Pause is one button and pauses", async () => {
    h.rows = [row("n1", { role: "news", type: "rss", displayName: "Spice Trade Weekly" }), row("o1", { displayName: "Table Story blog" })];
    await mount();
    const titles = Array.from(container.querySelectorAll("h2")).map((x) => x.textContent);
    expect(titles).toContain("News");
    expect(titles).toContain("Your own words and people you follow");
    expect(button("Remove Spice Trade Weekly")).toBeUndefined();
    await press("Pause Spice Trade Weekly");
    expect(h.patch).toHaveBeenCalledWith("n1", { status: "inactive" });
  });

  it("★a kind of source Peakhour cannot read yet never shows Working or a read time", async () => {
    h.rows = [row("ig", { type: "instagram_handle", identifier: "@kerala", displayName: "Kerala Kitchens", readable: false })];
    await mount();
    const rowEl = container.querySelector("#source-ig")!;
    expect(rowEl.textContent).toContain("Not read yet");
    expect(rowEl.textContent).toContain("Peakhour can't read Instagram accounts yet");
    expect(rowEl.textContent).not.toContain("Working");
    expect(rowEl.textContent).not.toMatch(/read \d|ago/);
  });

  it("★a suggestion asks why before it turns down, and saves the answer", async () => {
    h.rows = [row("a"), row("s1", { status: "suggested", displayName: "Slow Cooking South", suggestedReason: "Recipes that use whole spices.", trustScore: 0.6 })];
    await mount();
    expect(container.querySelector("[aria-labelledby=needs-you-title]")!.textContent).toContain("Fair match");
    await press("No thanks to Slow Cooking South");
    expect(text()).toContain("Why not “Slow Cooking South”?");
    await press("A competitor");
    await press("Turn it down");
    expect(h.patch).toHaveBeenCalledWith("s1", { status: "rejected", rejectionReason: "A competitor" });
  });

  it("Add it adds a suggestion", async () => {
    h.rows = [row("s1", { status: "suggested", displayName: "Indian Spice Buyers' Blog" })];
    await mount();
    await press("Add Indian Spice Buyers' Blog");
    expect(h.patch).toHaveBeenCalledWith("s1", { status: "active" });
  });

  it("★a turned-down source can be brought back, and shows what the person said", async () => {
    h.rows = [row("a"), row("r1", { status: "rejected", displayName: "Old blog", rejectionReason: "Not about my trade", rejectedBy: "user", canBringBack: true })];
    await mount();
    await press("Turned down");
    expect(text()).toContain("You said: Not about my trade");
    await press("Bring Old blog back");
    expect(h.patch).toHaveBeenCalledWith("r1", { status: "active" });
  });

  it("search that matches nothing says so and how to clear it", async () => {
    h.rows = [row("a"), row("b")];
    await mount();
    const input = container.querySelector("input[type=search]") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, "zzz");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(text()).toContain("No source in use has that name. Clear the search to see all 2.");
  });

  it("★a viewer sees the sources and the sentence, with no buttons that change anything and no add box", async () => {
    h.canEdit = false;
    h.rows = [row("a"), stopped];
    await mount();
    expect(text()).toContain("You can see sources, not change them. Ask an editor, admin or owner.");
    expect(button("Pause Source a")).toBeUndefined();
    expect(button("Use the new address for Coorg Growers' Journal")).toBeUndefined();
    expect(container.querySelector("#add-source-text")).toBeNull();
    expect(text()).toContain("Source a");
  });

  it("Edit opens the editor under the row; the address is read-only", async () => {
    h.rows = [row("a", { displayName: "Spice Trade Weekly" })];
    await mount();
    await press("Edit Spice Trade Weekly");
    const form = container.querySelector("form[aria-label='Edit Spice Trade Weekly']")!;
    expect(form).not.toBeNull();
    expect((form.querySelector("input[readonly]") as HTMLInputElement).value).toBe("https://a.example/");
    expect(form.textContent).toContain("To change the address, add the new one and pause this one.");
    expect(form.textContent).toContain("80 out of 100");
    expect((form.querySelector("button[type=submit]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("★?source= opens the list the source is in, marks it and scrolls to it", async () => {
    h.source = "p1";
    h.rows = [row("a"), row("p1", { status: "inactive", inactiveReason: "user", displayName: "Paused one" })];
    await mount();
    await act(async () => {});
    expect(container.querySelector("#source-p1")?.getAttribute("data-highlighted")).toBe("true");
    expect(scroll).toHaveBeenCalled();
    expect(container.querySelector("#source-a")).toBeNull();
  });

  it("the usage card shows the busiest sources and the 30-day figure", async () => {
    h.rows = [row("a", { usageCount: 9, displayName: "Spice Trade Weekly" }), row("b", { usageCount: 5 })];
    await mount();
    await vi.waitFor(() => expect(container.querySelector("[aria-labelledby=used-most-title]")?.textContent).toContain("14 were in the last 30 days"));
    const card = container.querySelector("[aria-labelledby=used-most-title]")!;
    expect(card.textContent).toContain("Spice Trade Weekly");
    expect(card.textContent).toContain("Times used since you added them, 14 in all. 14 were in the last 30 days.");
  });

  const paste = async (value: string) => {
    const box = container.querySelector("#add-source-text") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value")!.set!.call(box, value);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("★paste links and Peakhour works out each one; a bare @name is asked (X or Instagram) and Add stays off until it is chosen", async () => {
    h.rows = [row("a")];
    await mount();
    await paste("thespicepost.example/feed\n@keralakitchens\nnot a link");
    const list = container.querySelector("ul[aria-label='Sources ready to add']")!;
    expect(list.textContent).toContain("News feed · every day");
    expect(list.textContent).toContain("X or Instagram?");
    expect(text()).toContain("“not a link” isn't a link or an account name, so it will be skipped.");
    expect(text()).toContain("Choose X or Instagram for @keralakitchens before adding.");
    expect(button("Add 2 sources· free")!.disabled).toBe(true);
    await press("Instagram");
    expect(list.textContent).toContain("Instagram · Peakhour can't read these yet");
    expect(button("Add 2 sources· free")!.disabled).toBe(false);
    await press("Add 2 sources· free");
    expect(h.create.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      { type: "rss", identifier: "https://thespicepost.example/feed", displayName: "thespicepost.example", fetchFrequency: "daily" },
      { type: "instagram_handle", identifier: "@keralakitchens", displayName: "@keralakitchens", fetchFrequency: "daily" },
    ]);
    expect(text()).toContain("2 added");
  });

  it("★an undecided @name shows no kind chosen, in the row and in Change, and only X and Instagram to pick", async () => {
    h.rows = [row("a")];
    await mount();
    await paste("@rossbaines");
    await press("Change @rossbaines");
    const group = container.querySelector("[role=group][aria-label='What it is']")!;
    const options = Array.from(group.querySelectorAll("button"));
    expect(options.map((b) => b.textContent)).toEqual(["X", "Instagram"]);
    expect(options.every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
    await act(async () => options[1]!.click());
    expect(container.querySelector("ul[aria-label='Sources ready to add']")!.textContent).toContain("Instagram");
  });

  it("★Leave it out is undone by pasting the address again (its edits go when its line leaves the box)", async () => {
    h.rows = [row("a")];
    await mount();
    await paste("a.example/feed\nb.example/feed");
    await press("Change a.example");
    await press("Leave it out");
    expect(container.querySelector("ul[aria-label='Sources ready to add']")!.textContent).not.toContain("a.example");
    await paste("b.example/feed"); // the line is gone from the box
    await paste("a.example/feed\nb.example/feed"); // and pasted again
    expect(container.querySelector("ul[aria-label='Sources ready to add']")!.textContent).toContain("a.example");
  });

  it("★Confirm cannot run Find sources while sources are being added", async () => {
    let finish!: () => void;
    h.create.mockImplementationOnce(() => new Promise((r) => (finish = () => r({ _id: "1" }))));
    h.rows = [row("a")];
    await mount();
    const site = container.querySelector("#competitor-site") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(site), "value")!.set!.call(site, "rival.example");
      site.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const find = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.startsWith("Find sources"))!;
    await act(async () => find.click());
    expect(button("Confirm")).toBeTruthy();
    await paste("a.example/feed");
    await act(async () => {
      button("Add 1 source· free")!.click();
    });
    expect(button("Confirm")!.disabled).toBe(true);
    await act(async () => button("Confirm")!.click());
    expect(h.recommend).not.toHaveBeenCalled();
    await act(async () => finish());
  });

  it("★a plan change part-way keeps the rows not added in the box and names them in the banner", async () => {
    const { ApiError } = await import("@/lib/api");
    h.rows = [row("a")];
    h.create.mockImplementationOnce(async () => ({ _id: "1" })).mockImplementationOnce(async () => {
      throw new ApiError("PLAN", "not in plan", 402);
    });
    await mount();
    await paste("a.example/feed\nb.example/feed");
    await press("Add 2 sources· free");
    expect(text()).toContain("no longer in your subscription");
    expect(text()).toContain("Not added: b.example");
    expect((container.querySelector("#add-source-text") as HTMLTextAreaElement).value).toBe("b.example/feed");
    expect(container.querySelector("ul[aria-label='Sources ready to add']")!.textContent).toContain("b.example");
    expect(container.querySelector("ul[aria-label='Sources ready to add']")!.textContent).not.toContain("a.example");
  });

  it("choosing X makes it a readable account", async () => {
    h.rows = [row("a")];
    await mount();
    await paste("@rossbaines");
    await press("X");
    expect(container.querySelector("ul[aria-label='Sources ready to add']")!.textContent).toContain("X · every day");
    await press("Add 1 source· free");
    expect((h.create.mock.calls[0] as unknown[])[0]).toMatchObject({ type: "x_handle", identifier: "@rossbaines" });
  });

  it("★the Name box shows what is typed (My feed keeps its space); the request is trimmed", async () => {
    h.rows = [row("a")];
    await mount();
    await paste("a.example/feed");
    await press("Change thespicepost.example".replace("thespicepost", "a"));
    const name = container.querySelector("input[id^=add-name-]") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(name), "value")!.set!.call(name, "My ");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect((container.querySelector("input[id^=add-name-]") as HTMLInputElement).value).toBe("My ");
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(name), "value")!.set!.call(name, "My feed ");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Add 1 source· free");
    expect((h.create.mock.calls[0] as unknown[])[0]).toMatchObject({ displayName: "My feed" });
  });

  it("★Find sources: the button shows the price rounded to the nearest 5, the first press only asks, and only Confirm runs it", async () => {
    h.rows = [row("a")];
    await mount();
    const site = container.querySelector("#competitor-site") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(site), "value")!.set!.call(site, "rival.example");
      site.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const find = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.startsWith("Find sources"))!;
    expect(find.textContent).toBe("Find sources · 20 Peaks");
    await act(async () => find.click());
    expect(h.recommend).not.toHaveBeenCalled();
    expect(container.querySelector("[aria-label='Confirm finding sources']")!.textContent).toContain("Find sources from rival.example · 20 Peaks");
    await press("Cancel");
    expect(h.recommend).not.toHaveBeenCalled();
    await act(async () => find.click());
    await press("Confirm");
    expect(h.recommend).toHaveBeenCalledTimes(1);
    expect(h.recommend).toHaveBeenCalledWith("rival.example");
    expect(text()).toContain("No good matches for that website.");
  });

  it("★a price the rate card has not given still lets the person go on, with where the price is", async () => {
    h.cost = { state: "unknown" };
    h.rows = [row("a")];
    await mount();
    const site = container.querySelector("#competitor-site") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(site), "value")!.set!.call(site, "rival.example");
      site.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const find = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.startsWith("Find sources"))!;
    expect(find.disabled).toBe(false);
    await act(async () => find.click());
    expect(container.querySelector("[aria-label='Confirm finding sources']")!.textContent).toContain("The price is on your Peaks page.");
    await press("Confirm");
    expect(h.recommend).toHaveBeenCalledTimes(1);
  });

  it("★a row that fails is named and can be tried again on its own", async () => {
    h.rows = [row("a")];
    h.create.mockImplementationOnce(async () => ({ _id: "1" })).mockImplementationOnce(async () => {
      throw new Error("down");
    });
    await mount();
    const box = container.querySelector("#add-source-text") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value")!.set!.call(box, "a.example\nb.example/old");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("Add 2 sources· free");
    expect(text()).toContain("1 added, 1 failed:");
    expect(text()).toContain("https://b.example/old could not be added.");
    await press("Try that one again");
    expect(h.create).toHaveBeenCalledTimes(3);
    expect((h.create.mock.calls[2] as unknown[])[0]).toMatchObject({ identifier: "https://b.example/old" });
  });

  it("★?add=1 lands the cursor in the add box", async () => {
    h.add = "1";
    h.rows = [row("a")];
    await mount();
    await act(async () => {});
    expect(document.activeElement?.id).toBe("add-source-text");
  });

  it("★?add=1 puts the cursor in the add box as soon as the box is there, even while the list is still loading", async () => {
    h.add = "1";
    let release!: () => void;
    h.hold = new Promise<void>((r) => (release = r));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <Page />
        </QueryClientProvider>,
      );
    });
    expect(container.querySelector("[data-slot=loading-state]")).not.toBeNull(); // the list has not come back
    expect(document.activeElement?.id).toBe("add-source-text");
    h.rows = [row("a")];
    release();
    await act(async () => {});
  });

  it("★the 'read N ago' words keep moving while the page stays open (a clock ticking once a minute)", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-21T10:00:00Z"));
      h.rows = [row("a", { lastSuccessfulFetchAt: "2026-12-21T09:55:00Z" })];
      await mount();
      expect(text()).toContain("read 5 minutes ago");
      await act(async () => {
        vi.advanceTimersByTime(3 * 60 * 60_000);
      });
      expect(text()).toContain("read 3 hours ago");
      expect(text()).not.toContain("read 5 minutes ago");
    } finally {
      vi.useRealTimers();
    }
  });

  it("★a turned-down source offers Bring it back only when the api allows it; a Peakhour takedown says to contact support, and its reason is not 'You said'", async () => {
    h.rows = [
      row("a"),
      row("mine", { status: "rejected", displayName: "Mine", rejectedBy: "user", canBringBack: true, rejectionReason: "Not my trade" }),
      row("theirs", { status: "rejected", displayName: "Theirs", rejectedBy: "ops", canBringBack: false, rejectionReason: "Compliance" }),
    ];
    await mount();
    await press("Turned down");
    const mine = container.querySelector("#source-mine")!;
    const theirs = container.querySelector("#source-theirs")!;
    expect(mine.textContent).toContain("You said: Not my trade");
    expect(mine.querySelector("button[aria-label='Bring Mine back']")).not.toBeNull();
    expect(theirs.textContent).toContain("Peakhour removed it: Compliance");
    expect(theirs.textContent).not.toContain("You said");
    expect(theirs.querySelector("button[aria-label='Bring Theirs back']")).toBeNull();
    expect(theirs.textContent).toContain("Peakhour took this down. Contact support to restore.");
  });

  it("★a paused source that still carries a Peakhour takedown has no Turn back on", async () => {
    h.rows = [row("a"), row("p", { status: "inactive", inactiveReason: "user", displayName: "Paused", canBringBack: false })];
    await mount();
    await press("Paused");
    expect(container.querySelector("button[aria-label='Turn Paused back on']")).toBeNull();
    expect(container.querySelector("#source-p")!.textContent).toContain("Contact support to restore.");
  });

  it("★?source= on a stopped source scrolls to it in Needs you and marks it, without leaving In use", async () => {
    h.source = "coorg";
    h.rows = [row("a"), stopped];
    await mount();
    await act(async () => {});
    expect(container.querySelector("#needs-coorg")?.getAttribute("data-highlighted")).toBe("true");
    expect(scroll).toHaveBeenCalled();
    expect(container.querySelector("#source-a")).not.toBeNull();
  });

  it.each([
    [400, "Pick a business from the switcher to see its sources."],
    [401, "Your session ended."],
    [403, "You don't have access to this business's sources."],
    [503, "Peakhour had a problem reading them just now."],
    [0, "Check your connection and try again."],
  ])("★a failed load (%i) says its own reason", async (status, words) => {
    h.fail = true;
    h.status = status;
    await mount();
    expect(container.querySelector("[role=alert]")?.textContent).toContain(words);
    expect(container.querySelector("[role=alert]")?.textContent).not.toContain("still being read.They");
  });
});
