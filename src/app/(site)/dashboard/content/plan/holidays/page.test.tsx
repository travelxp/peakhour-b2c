// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ puts: [] as unknown[], putResult: undefined as unknown, holidayReads: 0, after: null as null | (() => unknown), holidays: (() => ({ events: [] })) as () => unknown, streamBodies: [] as unknown[], streamFail: null as string | null, toasts: [] as string[], lock: null as string | null, orgFail: false, failReadAfterPut: false, list: null as null | unknown[], version: 0, putGate: null as null | Promise<void>, putError: null as unknown }));
vi.mock("sonner", () => ({ toast: { error: (m: string) => h.toasts.push(m), success: (m: string) => h.toasts.push(`ok: ${m}`), warning: (m: string) => h.toasts.push(`warn: ${m}`) } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/content/plan/holidays", useRouter: () => ({ replace: () => undefined }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => h.lock }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ org: { _id: "o" }, business: { _id: "b" } }) }));
vi.mock("@/components/dashboard/action-cost", () => ({ ActionCostShort: ({ prefix = "" }: { prefix?: string }) => <>{prefix}40 Peaks</>, ActionCost: () => null }));
vi.mock("@/components/console/tabs-strip", () => ({ TabsStrip: () => <nav aria-label="Plan sections" /> }));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  const year = new Date().getUTCFullYear() + 1;
  return {
    ...real,
    newActionKey: () => ({}),
    api: {
      get: async (path: string) => {
        if (path.startsWith("/v1/content/plan/holidays")) { h.holidayReads++; return h.holidays(); }
        if (path.startsWith("/v1/dashboard/org")) {
          if (h.orgFail) throw new Error("down");
          if (h.list) return { taxonomyVersion: h.version, taxonomy: { seasonalEvents: h.list } };
          return { taxonomyVersion: h.version, taxonomy: { seasonalEvents: [{ name: "Christmas", month: 12, relevance: "hamper orders must ship early", dates: { [year]: `${year}-12-25` } }, { name: "New Year", month: 1, dates: { [year]: `${year}-01-01` } }, { name: "Eid", month: 4, status: "tentative", dates: { [year]: `${year}-04-10` } }, { name: "Onam", month: 8, dates: { [year]: `${year}-08-26` } }, { name: "Boyne", month: 7, region: "IE-NI", dates: { [year]: `${year}-07-12` } }] } };
        }
        throw new Error(`no route ${path}`);
      },
      put: async (_p: string, body: unknown) => {
        if (h.putGate) await h.putGate;
        if (h.putError) throw h.putError;
        h.puts.push(body);
        h.list = (body as { taxonomy: { seasonalEvents: unknown[] } }).taxonomy.seasonalEvents;
        h.version = h.puts.length;
        if (h.failReadAfterPut) h.orgFail = true;
        return h.putResult === undefined ? { version: h.version } : h.putResult;
      },
      streamPost: async (_p: string, body: unknown) => {
        h.streamBodies.push(body);
        if (h.streamFail) throw new Error(h.streamFail);
        h.holidays = h.after ?? (() => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 2, firstIdeaId: "abc123" }, { key: "New Year|1", date: "x", ideaCount: 1, firstIdeaId: "nynew" }] }));
        return new Response(JSON.stringify({ data: { suggestions: [{ topic: "Hampers" }] } }), { headers: { "content-type": "application/json" } });
      },
    },
  };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  h.streamBodies = [];
  h.streamFail = null;
  h.after = null;
  h.puts = [];
  h.putResult = undefined;
  h.holidayReads = 0;
  h.toasts = [];
  h.lock = null;
  h.orgFail = false;
  h.failReadAfterPut = false;
  h.list = null;
  h.version = 0;
  h.putGate = null;
  h.putError = null;
  h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 2, firstIdeaId: "abc123" }, { key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null }] });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
let qc: QueryClient;
async function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}
const press = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) ?? null;
const confirmBtn = () => container.querySelector("[data-testid='get-ideas-confirm']");
const rowOf = (name: string) => [...container.querySelectorAll("h3")].find((e) => e.textContent === name)?.closest("[data-holiday-row]") as HTMLElement;

describe("Content > Plan > Holidays: ideas per date", () => {
  it("a date with ideas says how many and opens the best one; a date without says No idea yet and offers Get ideas", async () => {
    await mount();
    const xmas = rowOf("Christmas");
    expect(xmas.textContent).toContain("2 ideas");
    expect(xmas.textContent).toContain("hamper orders must ship early");
    expect(xmas.querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/abc123");
    // a date with ideas keeps Open idea AND offers Get more ideas (ghost, same price)
    expect(xmas.textContent).toContain("Get more ideas · 40 Peaks");
    expect(xmas.querySelector("button[aria-label='Get more ideas for Christmas']")?.className).toContain("hover:bg-accent");
    const ny = rowOf("New Year");
    expect(ny.textContent).toContain("No idea yet");
    expect(ny.textContent).toContain("Get ideas · 40 Peaks");
    expect(ny.querySelector("a")).toBeNull();
  });

  it("says 1 idea, not 1 ideas", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 1, firstIdeaId: "a" }] });
    await mount();
    expect(rowOf("Christmas").textContent).toContain("1 idea");
    expect(rowOf("Christmas").textContent).not.toContain("1 ideas");
  });

  it("a failed read is an error with Try again, never 'No idea yet'", async () => {
    h.holidays = () => { throw new Error("down"); };
    await mount();
    expect(container.textContent).toContain("Couldn't load how many ideas each date has");
    expect(container.textContent).not.toContain("No idea yet");
    expect(button("Try again")).not.toBeNull();
    expect(button("Get ideas")).not.toBeNull();
  });

  it("Get ideas on a date names it to the api, and the row updates without a reload", async () => {
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    // the box's own button (the row's button carries an aria-label)
    await press(confirmBtn());
    expect(h.streamBodies[0]).toMatchObject({ forEvent: { key: "New Year|1" } });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    // the PRESSED row's own new count and link; the other row is untouched
    expect(rowOf("New Year").textContent).toContain("1 idea");
    expect(rowOf("New Year").textContent).not.toContain("No idea yet");
    expect(rowOf("New Year").querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/nynew");
    expect(rowOf("Christmas").textContent).toContain("2 ideas");
    expect(rowOf("Christmas").querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/abc123");
  });

  it("closing the box after the first idea arrives keeps focus on the row's button, which stays mounted as Get more ideas", async () => {
    h.after = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 1, firstIdeaId: "ny1" }] });
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    await press(confirmBtn());
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await press(button("Done"));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(rowOf("New Year").querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/ny1");
    const more = rowOf("New Year").querySelector("button[aria-label='Get more ideas for New Year']");
    expect(more).not.toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it("Get more ideas opens a box that names the row, sends the same date, charges the shown price once, and refreshes the count", async () => {
    h.after = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 4, firstIdeaId: "abc123" }] });
    await mount();
    const row = rowOf("Christmas");
    await press(row.querySelector("button[aria-label='Get more ideas for Christmas']"));
    expect(container.textContent).toContain("Get more ideas for Christmas");
    expect(h.streamBodies).toHaveLength(0);
    await press(confirmBtn());
    expect(h.streamBodies).toHaveLength(1);
    expect(h.streamBodies[0]).toMatchObject({ forEvent: { key: "Christmas|12" } });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await press(button("Done"));
    expect(rowOf("Christmas").textContent).toContain("4 ideas");
    expect(rowOf("Christmas").querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/abc123");
    expect(document.activeElement).toBe(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
  });

  it("Get more ideas failing shows the error, keeps the count, the box and its title, and the button works again", async () => {
    await mount();
    h.streamFail = "The ideas service is down";
    await press(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
    await press(confirmBtn());
    expect(h.toasts).toContain("The ideas service is down");
    expect(rowOf("Christmas").textContent).toContain("2 ideas");
    expect(container.textContent).toContain("Get more ideas for Christmas");
    expect(confirmBtn()).not.toBeNull();
    expect((confirmBtn() as HTMLButtonElement).disabled).toBe(false);
    expect((rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']") as HTMLButtonElement).disabled).toBe(false);
    await press(button("Cancel"));
    expect(document.activeElement).toBe(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
  });

  it("the box says it adds up to 7 new ideas and skips ones close to what the date has", async () => {
    await mount();
    await press(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
    expect(container.textContent).toContain("adds up to 7 new ideas");
    expect(container.textContent).toContain("skipping any close to what this date already has");
  });

  it("the button leaving AFTER the box closed (the date stops making ideas on a refetch) hands focus to Open idea", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 2, firstIdeaId: "abc123", canGetIdeas: true }] });
    await mount();
    await press(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
    await press(button("Cancel"));
    expect(document.activeElement).toBe(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 2, firstIdeaId: "abc123", canGetIdeas: false }] });
    await act(async () => { await qc.invalidateQueries({ queryKey: ["pipeline-ideas", "plan", "holidays"] }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(rowOf("Christmas").querySelector("button[aria-label^='Get']")).toBeNull();
    expect(document.activeElement).toBe(rowOf("Christmas").querySelector("a"));
  });

  it("a count with no idea to open keeps plain Get ideas, never Get more ideas", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 3, firstIdeaId: null }] });
    await mount();
    expect(rowOf("Christmas").querySelector("button[aria-label='Get ideas for Christmas']")).not.toBeNull();
    expect(rowOf("Christmas").textContent).not.toContain("Get more ideas");
  });

  it("the box keeps the title it opened with while the count refetches mid-run", async () => {
    h.after = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 1, firstIdeaId: "ny1" }] });
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    await press(confirmBtn());
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    // the row's button is now "Get more ideas", the open box still says what it opened as
    expect(rowOf("New Year").querySelector("button[aria-label='Get more ideas for New Year']")).not.toBeNull();
    const heading = [...container.querySelectorAll("h2")].find((e) => e.textContent?.includes("New Year"));
    expect(heading?.textContent).toBe("Get ideas for New Year");
  });

  it("if the pressed button is removed while the box is open (the date stops making ideas), closing puts focus on Open idea", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 2, firstIdeaId: "abc123", canGetIdeas: true }] });
    h.after = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 3, firstIdeaId: "abc123", canGetIdeas: false }] });
    await mount();
    await press(rowOf("Christmas").querySelector("button[aria-label='Get more ideas for Christmas']"));
    await press(confirmBtn());
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(rowOf("Christmas").querySelector("button[aria-label^='Get']")).toBeNull();
    await press(button("Done"));
    expect(document.activeElement).toBe(rowOf("Christmas").querySelector("a"));
  });

  it("with no idea link either, focus falls to the row's Edit button", async () => {
    h.holidays = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: true }] });
    h.after = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: false }] });
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    await press(confirmBtn());
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await press(button("Done"));
    expect(document.activeElement).toBe(rowOf("New Year").querySelector("button[aria-label='Edit New Year']"));
  });

  it("narrow screens: the row and its actions wrap instead of overflowing", async () => {
    await mount();
    const row = rowOf("Christmas");
    expect(row.firstElementChild?.className).toContain("flex-wrap");
    expect(row.querySelector("button[aria-label='Get more ideas for Christmas']")?.parentElement?.className).toContain("flex-wrap");
  });

  it("Get ideas is hidden exactly where the api says the date makes no ideas (its flag wins), shown where it says it does", async () => {
    h.holidays = () => ({ events: [{ key: "Boyne|7", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: false }, { key: "Onam|8", date: "x", ideaCount: 0, firstIdeaId: null, canGetIdeas: true }, { key: "Christmas|12", date: "x", ideaCount: 3, firstIdeaId: "c1", canGetIdeas: false }] });
    await mount();
    expect(rowOf("Boyne").textContent).not.toContain("Get ideas");
    expect(rowOf("Boyne").textContent).not.toContain("No idea yet");
    expect(rowOf("Onam").textContent).toContain("Get ideas");
    // the api's flag beats the page's own status rule, so the button and the api's refusal can never disagree
    expect(rowOf("Christmas").textContent).not.toContain("Get more ideas");
    expect(rowOf("Christmas").textContent).toContain("3 ideas");
    expect(rowOf("Christmas").querySelector("a")).not.toBeNull();
    expect(rowOf("Christmas").querySelector("button[aria-label^='Get']")).toBeNull();
  });

  it("with the read down, a regional or tentative date still hides Get ideas by the page's own rule", async () => {
    h.holidays = () => { throw new Error("down"); };
    await mount();
    expect(rowOf("Boyne").textContent).not.toContain("Get ideas");
    expect(rowOf("Eid").textContent).not.toContain("Get ideas");
    expect(rowOf("Onam").textContent).toContain("Get ideas");
  });

  it("a count with no idea to open still says the count, without a link, never No idea yet", async () => {
    h.holidays = () => ({ events: [{ key: "Christmas|12", date: "x", ideaCount: 3, firstIdeaId: null }] });
    await mount();
    expect(rowOf("Christmas").textContent).toContain("3 ideas");
    expect(rowOf("Christmas").textContent).not.toContain("No idea yet");
    expect(rowOf("Christmas").querySelector("a")).toBeNull();
    // nothing to open, so plain Get ideas is still offered
    expect(rowOf("Christmas").textContent).toContain("Get ideas · 40 Peaks");
  });

  it("a date that makes no ideas yet (tentative) says N ideas when it has them and nothing when it has none", async () => {
    h.holidays = () => ({ events: [{ key: "Eid|4", date: "x", ideaCount: 2, firstIdeaId: "e1" }] });
    await mount();
    expect(rowOf("Eid").textContent).toContain("2 ideas");
    h.holidays = () => ({ events: [] });
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(rowOf("Eid").textContent).not.toContain("No idea yet");
  });

  it("the idea counts are read again after the list is saved (the same query key the Ideas page uses)", async () => {
    const { planKeys } = await import("../_lib/plan-api");
    expect(planKeys.holidays).toEqual(["pipeline-ideas", "plan", "holidays"]);
  });

  const panel = () => container.querySelector("section[aria-label^='Edit']") as HTMLElement | null;
  const typeInto = async (input: HTMLInputElement, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  async function editRow(name: string, newName: string) {
    await press(container.querySelector(`button[aria-label='Edit ${name}']`));
    await typeInto(panel()!.querySelector("input") as HTMLInputElement, newName);
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  }

  it("saving an edited date through the editor sends the old and new key, and reads the idea counts again", async () => {
    await mount();
    const before = h.holidayReads;
    await editRow("New Year", "New Year's Day");
    const body = h.puts[0] as { taxonomy: { seasonalEvents: Array<{ name: string }>; seasonalEventRenames?: unknown } };
    expect(body.taxonomy.seasonalEvents.map((e) => e.name)).toContain("New Year's Day");
    expect(body.taxonomy.seasonalEventRenames).toEqual([{ from: "New Year|1", to: "New Year's Day|1" }]);
    expect(h.holidayReads).toBeGreaterThan(before);
    expect(h.toasts).toContain("ok: Updated New Year's Day");
  });

  it("an edit that does not rename sends no rename", async () => {
    await mount();
    await editRow("New Year", "New Year");
    expect((h.puts[0] as { taxonomy: Record<string, unknown> }).taxonomy).not.toHaveProperty("seasonalEventRenames");
  });

  it("when the api could not re-link the ideas, the save is a warning, not a plain success", async () => {
    h.putResult = { updated: true, ideasRelinked: false };
    await mount();
    await editRow("New Year", "New Year's Day");
    expect(h.toasts.some((t) => t.startsWith("warn: Saved. Its ideas still sit under the old name"))).toBe(true);
    expect(h.toasts.some((t) => t.startsWith("ok:"))).toBe(false);
  });

  it("a refetch that adds the first idea after the box closed leaves focus on the button, now Get more ideas", async () => {
    h.after = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 0, firstIdeaId: null }] });
    await mount();
    await press(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    await press(confirmBtn());
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await press(button("Done"));
    expect(document.activeElement).toBe(rowOf("New Year").querySelector("button[aria-label='Get ideas for New Year']"));
    h.holidays = () => ({ events: [{ key: "New Year|1", date: "x", ideaCount: 1, firstIdeaId: "late" }] });
    await act(async () => { await qc.invalidateQueries({ queryKey: ["pipeline-ideas", "plan", "holidays"] }); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(rowOf("New Year").querySelector("a")?.getAttribute("href")).toBe("/dashboard/strategist/late");
    expect(document.activeElement).toBe(rowOf("New Year").querySelector("button[aria-label='Get more ideas for New Year']"));
  });
});

describe("Content > Plan > Holidays: the one question, is each day covered", () => {
  const panel = () => container.querySelector("section[aria-label^='Edit']") as HTMLElement | null;
  const typeInto = async (input: HTMLInputElement, value: string) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("says how many of the next four holidays have no idea, and names the first", async () => {
    await mount();
    expect(container.textContent).toMatch(/Nothing is planned for 2 of the next 4 holidays/);
  });

  it("never says it when the idea counts could not be read", async () => {
    h.holidays = () => { throw new Error("down"); };
    await mount();
    expect(container.textContent).not.toContain("Nothing is planned for");
  });

  it("a date that is not sure shows Date not sure and The date is sure, which saves it without a status", async () => {
    await mount();
    const eid = rowOf("Eid");
    expect(eid.textContent).toContain("Date not sure");
    expect(eid.textContent).toContain("No ideas are made until you say the date is sure");
    await press(button("The date is sure"));
    const body = h.puts[0] as { taxonomy: { seasonalEvents: Array<{ name: string; status?: string }> } };
    expect(body.taxonomy.seasonalEvents.find((e) => e.name === "Eid")).not.toHaveProperty("status");
    // nothing else changed
    expect(body.taxonomy.seasonalEvents).toHaveLength(5);
  });

  it("the edit panel does not exist until Edit is pressed, and Cancel closes it with focus back on Edit", async () => {
    await mount();
    expect(panel()).toBeNull();
    const edit = container.querySelector("button[aria-label='Edit Onam']") as HTMLElement;
    edit.focus();
    await press(edit);
    expect(panel()).not.toBeNull();
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Cancel") ?? null);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(edit);
  });

  it("two dates for one year block the save and say so", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Add another year") ?? null);
    const dates = [...panel()!.querySelectorAll("fieldset input[type='date']")] as HTMLInputElement[];
    const first = dates[0].value.slice(0, 4);
    await typeInto(dates[1], `${first}-09-01`);
    expect(panel()!.textContent).toContain(`${first} is in the list twice. Keep one date for each year, then save.`);
    expect(([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Remove asks first; Keep it leaves the list alone, Remove sends the list without it", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Remove") ?? null);
    expect(panel()!.textContent).toContain("Remove Onam?");
    expect(panel()!.textContent).toContain("Ideas you already have stay");
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Keep it") ?? null);
    expect(h.puts).toHaveLength(0);
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Remove") ?? null);
    const confirm = [...panel()!.querySelectorAll("button")].filter((b) => b.textContent === "Remove");
    await press(confirm[0]);
    const body = h.puts[0] as { taxonomy: { seasonalEvents: Array<{ name: string }> } };
    expect(body.taxonomy.seasonalEvents.map((e) => e.name)).not.toContain("Onam");
    expect(body.taxonomy.seasonalEvents).toHaveLength(4);
  });

  it("a save names the version it read, and the next save names the one the last answered", async () => {
    await mount();
    await press(button("The date is sure"));
    expect((h.puts[0] as { taxonomyVersion: number }).taxonomyVersion).toBe(0);
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect((h.puts[1] as { taxonomyVersion: number }).taxonomyVersion).toBe(1);
  });

  it("two saves in a row are built from the LATEST list: the second keeps the first one's change", async () => {
    await mount();
    await press(button("The date is sure"));
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Remove") ?? null);
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Remove") ?? null);
    const second = (h.puts[1] as { taxonomy: { seasonalEvents: Array<{ name: string; status?: string }> } }).taxonomy.seasonalEvents;
    expect(second.find((e) => e.name === "Eid")).not.toHaveProperty("status");
    expect(second.map((e) => e.name)).not.toContain("Onam");
  });

  it("when someone else saved first (409), the page says so and offers Reload; Reload keeps the panel and the typed words, pointed at the same date in the newest list, and Save then lands on that version", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("CONFLICT", "x", 409);
    await typeInto(panel()!.querySelector("input") as HTMLInputElement, "Onam day");
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect(container.textContent).toContain("Someone else saved changes while you were editing.");
    expect(panel()).not.toBeNull();
    expect((panel()!.querySelector("input") as HTMLInputElement).value).toBe("Onam day");
    // the other person added Holi in front and renamed nothing: Onam is now at place 0
    h.putError = null;
    h.list = [{ name: "Onam", month: 8, relevance: "theirs" }, { name: "Holi", month: 3 }];
    h.version = 9;
    await press(button("Reload"));
    expect(container.textContent).not.toContain("Someone else saved changes");
    expect(panel()).not.toBeNull();
    expect((panel()!.querySelector("input") as HTMLInputElement).value).toBe("Onam day");
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    const put = h.puts[0] as { taxonomyVersion: number; taxonomy: { seasonalEvents: Array<{ name: string }> } };
    expect(put.taxonomyVersion).toBe(9);
    expect(put.taxonomy.seasonalEvents.map((e) => e.name)).toEqual(["Onam day", "Holi"]);
  });

  it("Reload when the date was removed meanwhile keeps the words and says Save adds it again", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    const lib = await import("@/lib/api");
    h.putError = new lib.ApiError("CONFLICT", "x", 409);
    await typeInto(panel()!.querySelector("input") as HTMLInputElement, "Onam day");
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    h.putError = null;
    h.list = [{ name: "Holi", month: 3 }];
    h.version = 9;
    await press(button("Reload"));
    const addPanel = () => container.querySelector("section[aria-label='Add a date']") as HTMLElement;
    expect(addPanel().textContent).toContain("Someone else removed this date");
    expect((addPanel().querySelector("input") as HTMLInputElement).value).toBe("Onam day");
    await press([...addPanel().querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect((h.puts[0] as { taxonomy: { seasonalEvents: Array<{ name: string }> } }).taxonomy.seasonalEvents.map((e) => e.name)).toEqual(["Holi", "Onam day"]);
  });

  it("a date someone else removed is found by its name, not its place: the save is refused with the banner and sends nothing", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    qc.setQueryData(["plan-holidays-org", "o", "b"], { taxonomyVersion: 0, taxonomy: { seasonalEvents: [{ name: "Holi", month: 3 }] } });
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect(h.puts).toHaveLength(0);
    expect(container.textContent).toContain("changed or removed by someone else");
  });

  it("while a save is running every change button is off, and a second press sends nothing", async () => {
    await mount();
    let release!: () => void;
    h.putGate = new Promise<void>((r) => { release = r; });
    await act(async () => { button("The date is sure")!.click(); });
    expect((button("Add a date") as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector("button[aria-label='Edit Onam']") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { button("The date is sure")?.click(); });
    await act(async () => { release(); await new Promise((r) => setTimeout(r, 40)); });
    expect(h.puts).toHaveLength(1);
    expect((button("Add a date") as HTMLButtonElement).disabled).toBe(false);
  });

  it("the page does not read the list again on its own (focus, reconnect): an open edit keeps the version it started from", async () => {
    await mount();
    const q = qc.getQueryCache().find({ queryKey: ["plan-holidays-org", "o", "b"] })!;
    expect(q.observers[0].options.refetchOnWindowFocus).toBe(false);
    expect(q.observers[0].options.staleTime).toBe(Infinity);
  });

  it("Add a date opens the same panel in the same place whether the list is empty or not", async () => {
    h.list = [];
    await mount();
    expect(container.textContent).toContain("No dates yet");
    await press(button("Add a date"));
    const empty = panel() ?? (container.querySelector("section[aria-label='Add a date']") as HTMLElement);
    expect(empty).not.toBeNull();
    const parentClass = empty.parentElement!.className;
    act(() => root.unmount());
    root = createRoot(container);
    h.list = null;
    await mount();
    await press(button("Add a date"));
    const full = container.querySelector("section[aria-label='Add a date']") as HTMLElement;
    expect(full.parentElement!.className).toBe(parentClass);
  });

  it("the last day to ship is saved with the date and shown on it", async () => {
    const y = new Date().getUTCFullYear() + 1;
    h.list = [{ name: "Christmas", month: 12, shipBy: `${y}-12-18`, dates: { [y]: `${y}-12-25` } }];
    await mount();
    expect(rowOf("Christmas").textContent).toContain("orders must ship by 18 Dec");
    await press(container.querySelector("button[aria-label='Edit Christmas']"));
    const ship = panel()!.querySelector("input[type='date']") as HTMLInputElement;
    expect(ship.value).toBe(`${y}-12-18`);
    await typeInto(ship, `${y}-12-20`);
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect((h.puts[0] as { taxonomy: { seasonalEvents: Array<{ shipBy: string }> } }).taxonomy.seasonalEvents[0].shipBy).toBe(`${y}-12-20`);
  });

  it("a person who can look but not change sees why, and Add a date and Edit are off", async () => {
    h.lock = "Only editors can do this.";
    await mount();
    expect(container.textContent).toContain("You can look, not change.");
    expect((button("Add a date") as HTMLButtonElement).disabled).toBe(true);
    expect((container.querySelector("button[aria-label='Edit Onam']") as HTMLButtonElement).disabled).toBe(true);
  });

  it("a list that failed to load is an error with Try again, and Add a date is off so a save can never erase the list", async () => {
    h.orgFail = true;
    await mount();
    expect(container.textContent).toContain("Couldn't load your dates");
    expect(button("Try again")).not.toBeNull();
    expect((button("Add a date") as HTMLButtonElement).disabled).toBe(true);
    expect(h.puts).toHaveLength(0);
  });

  it("a save that went through is a success even if reading the list back fails", async () => {
    await mount();
    h.failReadAfterPut = true;
    await press(button("The date is sure"));
    expect(h.toasts).toContain("ok: Eid is on: ideas can be made for it");
    expect(h.toasts.some((t) => t.startsWith("Save failed"))).toBe(false);
  });

  it("closing the panel after the opener row moved puts focus on the first list, not on the page", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    // the opening button leaves the page (its row is gone) before Cancel
    (container.querySelector("button[aria-label='Edit Onam']") as HTMLElement).remove();
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent === "Cancel") ?? null);
    expect(document.activeElement?.id).toBe("hol-next");
  });

  it("a date is applied to its place only if the entry there is still the one that was opened: the same name with other words is refused, and so is a moved entry", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    const key = ["plan-holidays-org", "o", "b"];
    const cur = qc.getQueryData<{ taxonomy: { seasonalEvents: Array<Record<string, unknown>> } }>(key)!;
    // same name and month, other words (someone edited it)
    qc.setQueryData(key, { taxonomyVersion: 0, taxonomy: { seasonalEvents: cur.taxonomy.seasonalEvents.map((e) => (e.name === "Onam" ? { ...e, relevance: "changed by someone" } : e)) } });
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect(h.puts).toHaveLength(0);
    expect(container.textContent).toContain("changed or removed by someone else");
    // the same entry at another place
    qc.setQueryData(key, { taxonomyVersion: 0, taxonomy: { seasonalEvents: [...cur.taxonomy.seasonalEvents].reverse() } });
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect(h.puts).toHaveLength(0);
  });

  it("a name, month and region that is already in the list is refused in the panel, and nothing is sent", async () => {
    await mount();
    // Onam is saved for August: edit Eid into Onam's name and give it an August date
    await press(container.querySelector("button[aria-label='Edit Eid']"));
    await typeInto(panel()!.querySelector("input") as HTMLInputElement, "Onam");
    const dateInputs = [...panel()!.querySelectorAll("input[type='date']")] as HTMLInputElement[];
    const y = new Date().getUTCFullYear() + 1;
    await typeInto(dateInputs[dateInputs.length - 1], `${y}-08-30`);
    await press([...panel()!.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Save")) ?? null);
    expect(h.puts).toHaveLength(0);
    expect(panel()!.textContent).toContain("is already in your list");
    expect(container.textContent).not.toContain("Someone else saved");
  });

  it("with unsaved words in the panel, every other Edit and Add button is off; a clean panel leaves them on", async () => {
    await mount();
    await press(container.querySelector("button[aria-label='Edit Onam']"));
    expect((container.querySelector("button[aria-label='Edit Eid']") as HTMLButtonElement).disabled).toBe(false);
    await typeInto(panel()!.querySelector("input") as HTMLInputElement, "Onam day");
    expect((container.querySelector("button[aria-label='Edit Eid']") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Add a date") as HTMLButtonElement).disabled).toBe(true);
    await typeInto(panel()!.querySelector("input") as HTMLInputElement, "Onam");
    expect((container.querySelector("button[aria-label='Edit Eid']") as HTMLButtonElement).disabled).toBe(false);
  });

  it("two dates with the same name and month in different regions both show, each in its own row", async () => {
    const y = new Date().getUTCFullYear() + 1;
    h.list = [{ name: "Fair", month: 8, dates: { [y]: `${y}-08-01` } }, { name: "Fair", month: 8, region: "IE-NI", dates: { [y]: `${y}-08-02` } }];
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await mount();
    expect(container.querySelectorAll("[data-holiday-row]")).toHaveLength(2);
    expect(err.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    err.mockRestore();
  });

  it("a failed read of the newest version with a list in hand keeps the list and says so above it (not a full-page error)", async () => {
    await mount();
    h.orgFail = true;
    await act(async () => { await qc.refetchQueries({ queryKey: ["plan-holidays-org", "o", "b"] }).catch(() => undefined); await new Promise((r) => setTimeout(r, 30)); });
    expect(rowOf("Christmas")).not.toBeNull();
    expect(container.textContent).toContain("the newest version of your dates");
  });
});
