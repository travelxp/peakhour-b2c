// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ idea: {} as Record<string, unknown>, fail: null as null | { status: number }, pushes: [] as string[], stars: [] as boolean[], asides: [] as string[], deletes: [] as string[], posts: [] as string[], lock: null as string | null }));
vi.mock("sonner", () => ({ toast: { error: () => undefined, success: () => undefined, warning: () => undefined } }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "idea1" }),
  useRouter: () => ({ push: (p: string) => h.pushes.push(p) }),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a> }));
// the step panels are separate files that load on demand; this test is about the page around them
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="panel" /> }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d.slice(0, 10), formatDateTime: (d: string) => d }) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => h.lock, useRoleAbilities: () => ({ canEdit: true }) }));
vi.mock("@/components/role-fence", () => ({ RoleFence: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/api/content", () => ({
  getVoiceCards: async () => [{ _id: "v", category: "x", voice: { tone: ["Warm", "plain"], signaturePhrases: ["packed the week it ships"], avoidPhrases: ["exotic"] } }],
  setIdeaStarred: async (_id: string, v: boolean) => { h.stars.push(v); return { starred: v }; },
  deleteIdea: async (id: string) => { h.deletes.push(id); return { deleted: true }; },
}));
vi.mock("@/lib/api", async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    api: {
      get: async () => {
        if (h.fail) throw new (real.ApiError as new (c: string, m: string, s: number) => Error)("X", "no", h.fail.status);
        return h.idea;
      },
      post: async (p: string) => { h.posts.push(p); if (p.includes("set-aside")) h.asides.push(p); return {}; },
    },
  };
});

const Page = (await import("./page")).default;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  Object.assign(h, { fail: null, pushes: [], stars: [], asides: [], deletes: [], posts: [], lock: null });
  h.idea = {
    _id: "idea1", title: "Christmas hamper gift guide", description: "Newsletter to your readers.", status: "writing", starred: false, origin: "holiday", forEvent: { key: "Christmas|12", date: "2026-12-25" },
    targetAudience: "Past hamper buyers", angle: "Three boxes", contentFormat: "newsletter", aiScore: 8, priority: 4, channels: ["newsletter", "linkedin", "instagram"], tags: ["Hampers"], notes: "Mention free gift wrap.",
    content: { html: "<p>x</p>", subject: "s", wordCount: 412, version: 1, qualityScore: 8, qualityNotes: "Strong opening.", dataCitations: [{ claim: "Cloves keep their scent for three years", confidence: "ai_estimated" }, { claim: "Mini festive hamper is 1,250", confidence: "verified", source: "your store" }] },
  };
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
async function mount(waitMs = 30) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => { root.render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>); });
  await act(async () => { await new Promise((r) => setTimeout(r, waitMs)); });
}
const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) ?? null;
const press = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };

describe("the one idea page", () => {
  it("has a way back to Plan, the five steps with the current one marked, and opens on it first", async () => {
    await mount();
    expect(container.querySelector("a[href='/dashboard/content/plan']")?.textContent).toContain("Plan");
    const steps = container.querySelector("ol[aria-label='How far along this is']")!;
    expect([...steps.querySelectorAll("li")].map((l) => l.textContent?.replace(/\s+/g, " ").trim())).toEqual(expect.arrayContaining([expect.stringContaining("Writing")]));
    expect(steps.querySelector("li[aria-current='step']")?.textContent).toContain("Writing");
    const sections = [...container.querySelectorAll("details")];
    expect(sections[0].id).toBe("step-write");
    expect(sections[0].open).toBe(true);
    // the others are one line each: closed, and nothing mounted inside
    expect(sections.slice(1).every((d) => !d.open)).toBe(true);
    expect(container.querySelectorAll("[data-testid='panel']")).toHaveLength(1);
  });

  it("pressing a step line opens it and mounts its panel; the current one stays open", async () => {
    await mount();
    await press(button("Idea"));
    expect((container.querySelector("#step-overview") as HTMLDetailsElement).open).toBe(true);
    expect(container.querySelector("#step-overview")?.textContent).toContain("Holiday: Christmas, 25 Dec");
    expect((container.querySelector("#step-write") as HTMLDetailsElement).open).toBe(true);
  });

  it("Step 1 says where it came from, who it is for, how strong, the labels and notes, with no form to fill in", async () => {
    await mount();
    await press(button("Idea"));
    const t = container.querySelector("#step-overview")!.textContent!;
    for (const w of ["Came from", "Past hamper buyers", "Three boxes", "Strong", "8 out of 10", "priority 4 of 5", "Hampers", "Mention free gift wrap."]) expect(t).toContain(w);
    expect(container.querySelector("#step-overview input")).toBeNull();
    expect(container.querySelector("#step-overview a[href='/dashboard/content/plan/holidays']")?.textContent).toBe("See the date");
  });

  it("puts a line with no source at the top and in the facts beside the draft, in plain words", async () => {
    await mount();
    const banner = container.querySelector("[role='status']")!;
    expect(banner.textContent).toContain("One line needs you before this goes out.");
    expect(banner.textContent).toContain("Cloves keep their scent for three years");
    const facts = container.querySelector("section[aria-labelledby='idea-facts']")!;
    expect(facts.textContent).toContain("No source found");
    expect(facts.textContent).toContain("Checked: your store");
    expect(facts.textContent).not.toMatch(/verified|inferred|estimated/i);
  });

  it("no banner when every line has a source", async () => {
    (h.idea.content as { dataCitations: unknown[] }).dataCitations = [{ claim: "A", confidence: "verified" }];
    await mount();
    expect(container.textContent).not.toContain("needs you before this goes out");
  });

  it("shows the writing check, the voice and where else it suits", async () => {
    await mount();
    expect(container.textContent).toContain("8 out of 10");
    expect(container.textContent).toContain("Strong opening.");
    expect(container.textContent).toContain("packed the week it ships");
    expect(container.textContent).toContain("Avoids “exotic”");
    const else_ = container.querySelector("section[aria-labelledby='idea-else']")!;
    expect(else_.textContent).toContain("LinkedIn");
    expect(else_.textContent).toContain("Instagram");
    expect(else_.textContent).not.toContain("newsletter");
    expect(else_.querySelector("a")?.getAttribute("href")).toContain("/dashboard/content/create?text=");
  });

  it("Kept is a toggle that saves; Not now is only for an idea not started", async () => {
    await mount();
    expect(button("Keep")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("Not now")).toBeNull();
    await press(button("Keep"));
    expect(h.stars).toEqual([true]);
  });

  it("Not now sets an idea not started aside and goes back to Plan", async () => {
    h.idea.status = "planned";
    h.idea.content = undefined;
    await mount();
    await press(button("Not now"));
    expect(h.asides).toEqual(["/v1/content/plan/ideas/idea1/set-aside"]);
    expect(h.pushes).toEqual(["/dashboard/content/plan"]);
  });

  it("Delete asks first, and a kept idea cannot be deleted from here", async () => {
    await mount();
    await press(button("Delete"));
    expect(document.body.textContent).toContain("Delete this idea?");
    expect(document.body.textContent).toContain("choose Not now");
    expect(h.deletes).toEqual([]);
    const confirm = [...document.querySelectorAll("button")].filter((b) => b.textContent === "Delete").pop()!;
    await press(confirm);
    expect(h.deletes).toEqual(["idea1"]);
    expect(h.pushes).toEqual(["/dashboard/content/plan"]);
  });

  it("a kept idea has Delete off, with the way out in its title", async () => {
    h.idea.starred = true;
    await mount();
    const del = button("Delete") as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    expect(del.title).toContain("Not now");
  });

  it("Send for OK is the main button once the draft is written, free, and sends it", async () => {
    await mount();
    expect(button("Send for OK")?.textContent).toContain("free");
    await press(button("Send for OK"));
    expect(h.posts).toContain("/v1/content/ideas/idea1/submit-review");
  });

  it("no Send for OK before there is a draft", async () => {
    h.idea.status = "brief_ready";
    h.idea.content = undefined;
    await mount();
    expect(button("Send for OK")).toBeNull();
  });

  it("a person who can look but not change has every change button off", async () => {
    h.lock = "Only editors can do this.";
    await mount();
    for (const t of ["Keep", "Delete", "Send for OK"]) expect((button(t) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a read that failed is an error with Try again (and the way back), not an empty page", async () => {
    h.fail = { status: 500 };
    // the page tries twice more (1 s, then 2 s) before it calls it a failure
    await mount(3400);
    expect(container.textContent).toContain("Couldn't load this idea");
    expect(button("Try again")).not.toBeNull();
    expect(container.querySelector("a[href='/dashboard/content/plan']")).not.toBeNull();
  });

  it("another business's idea hands over to the not-found page", async () => {
    h.fail = { status: 404 };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(mount()).rejects.toThrow("NEXT_NOT_FOUND");
    spy.mockRestore();
  });
});
