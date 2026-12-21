// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import React, { act } from "react";
import type { NewsletterOverview } from "@/lib/api/newsletter-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let query: { isPending: boolean; isError: boolean; data?: NewsletterOverview; refetch: () => void } = { isPending: false, isError: false, refetch: () => {} };
let health: string | undefined = "healthy";
// the home summary: "loaded" has a channels list (the Beehiiv row only when `health` is set); "loading" and "error" have no data
let summaryState: "loaded" | "loading" | "error" = "loaded";
let activeJob: string | null = null;
let roleNote: string | null = null;

vi.mock("@/lib/api/newsletter-page", async (orig) => ({ ...(await orig<typeof import("@/lib/api/newsletter-page")>()), useNewsletterOverview: () => query }));
vi.mock("@/hooks/use-home-summary", () => ({
  useHomeSummary: () => ({
    isPending: summaryState === "loading",
    isError: summaryState === "error",
    data: summaryState === "loaded" ? { channels: [{ key: "instagram", name: "Instagram", health: "healthy" }, ...(health ? [{ key: "beehiiv", name: "Beehiiv", health }] : [])] } : undefined,
  }),
}));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleNote: () => roleNote }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ user: { preferences: null } }) }));

import { NewsletterOverviewTab } from "./overview";

const base = (over: Partial<NewsletterOverview> = {}): NewsletterOverview => ({
  issues: { total: 26, read: 22, halfRead: 0, unread: 3, cannotRead: 1, noWords: 1 },
  readPeaksEach: 5,
  latest: { id: "i1", title: "Cardamom: the harvest issue", sentAt: "2026-11-04T10:00:00Z", readers: 2140, opened: 1030, openRate: 0.4813 },
  waiting: null,
  useAgain: [{ id: "i1", title: "Cardamom: the harvest issue", sentAt: "2026-11-04T10:00:00Z", adRating: 8, why: "Posts with people in them do well for you" }],
  notAvailable: { visits: "Not available yet: visits", leads: "Not available yet: leads", sales: "Not available yet: sales" },
  ...over,
});

const mounted: Array<{ host: HTMLDivElement; root: Root }> = [];
function mount(onRead = vi.fn(), onReuse = vi.fn()) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  mounted.push({ host, root });
  act(() => root.render(<NewsletterOverviewTab stats={undefined} statsLoading={false} statsError={false} statsFetching={false} onRetryStats={() => {}} onRead={onRead} reading={false} activeJobId={activeJob} onReuse={onReuse} />));
  return { host, onRead, onReuse };
}
const button = (host: HTMLElement, text: string) => Array.from(host.ownerDocument.querySelectorAll("button")).find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined;

beforeEach(() => {
  query = { isPending: false, isError: false, data: base(), refetch: () => {} };
  health = "healthy";
  summaryState = "loaded";
  activeJob = null;
  roleNote = null;
});
afterEach(() => {
  for (const m of mounted.splice(0)) {
    act(() => m.root.unmount());
    m.host.remove();
  }
  document.body.innerHTML = "";
});

describe("Newsletter Overview", () => {
  it("shows readers and the open rate, and says why visits, leads and sales are not there (never a 0)", () => {
    const { host } = mount();
    expect(host.textContent).toContain("2,140");
    expect(host.textContent).toContain("48%");
    expect(host.textContent).toContain("1,030 people opened Cardamom: the harvest issue");
    expect(host.textContent).toContain("Not available yet: visits");
    expect(host.textContent).toContain("Not available yet: leads");
    expect(host.textContent).toContain("Not available yet: sales");
  });

  it("★a failed read is an error with Try again, not an empty page", () => {
    query = { isPending: false, isError: true, data: undefined, refetch: () => {} };
    const { host } = mount();
    expect(host.textContent).not.toContain("No issues yet");
    expect(host.textContent).not.toContain("Connect Beehiiv");
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(button(host, "Try again")).toBeDefined();
  });

  it("loading is not empty", () => {
    query = { isPending: true, isError: false, data: undefined, refetch: () => {} };
    const { host } = mount();
    expect(host.textContent).not.toContain("No issues yet");
  });

  it("no issues: not connected offers the way in, connected says nothing was sent", () => {
    query = { ...query, data: base({ issues: { total: 0, read: 0, halfRead: 0, unread: 0, cannotRead: 0, noWords: 0 } }) };
    health = "disconnected";
    expect(mount().host.textContent).toContain("Connect Beehiiv");
    health = "healthy";
    expect(mount().host.textContent).toContain("Beehiiv is connected, but nothing has been sent from it.");
  });

  it("★a Beehiiv channel missing from a loaded summary is not connected: Connect is offered", () => {
    query = { ...query, data: base({ issues: { total: 0, read: 0, halfRead: 0, unread: 0, cannotRead: 0, noWords: 0 } }) };
    health = undefined;
    const { host } = mount();
    expect(host.textContent).toContain("Connect Beehiiv");
    expect(host.textContent).not.toContain("is connected");
  });

  it("★while the summary loads or fails the state is unknown: never claims connected", () => {
    query = { ...query, data: base({ issues: { total: 0, read: 0, halfRead: 0, unread: 0, cannotRead: 0, noWords: 0 } }) };
    for (const st of ["loading", "error"] as const) {
      summaryState = st;
      const { host } = mount();
      expect(host.textContent).not.toContain("is connected");
      expect(host.textContent).toContain("No issues yet");
    }
  });

  it("★a reading job already running turns Read off and links to it", () => {
    activeJob = "job7";
    const { host } = mount();
    expect(button(host, "Read 3 issues")!.disabled).toBe(true);
    const link = Array.from(host.querySelectorAll("a")).find((a) => a.textContent?.includes("Follow it in Activity"));
    expect(link?.getAttribute("href")).toBe("/dashboard/tasks?jobId=job7");
  });

  it("★reading is priced per issue, asks first and says what it costs; pressing the verb starts it for the unread ones", () => {
    const { host, onRead } = mount();
    const read = button(host, "Read 3 issues")!;
    expect(read.textContent).toContain("15 Peaks");
    act(() => read.click());
    const dialog = document.body.textContent ?? "";
    expect(dialog).toContain("Read 3 issues for 15 Peaks?");
    expect(dialog).toContain("at 5 Peaks each");
    expect(dialog).toContain("An issue with no words to read is not charged");
    expect(onRead).not.toHaveBeenCalled();
    act(() => button(host, "Not now")!.click());
    expect(onRead).not.toHaveBeenCalled();
    act(() => read.click());
    act(() => (Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Read 3 issues") as HTMLButtonElement).click());
    expect(onRead).toHaveBeenCalledWith("untagged");
  });

  it("finishing half-read issues says it leaves the others alone and starts the incomplete mode", () => {
    query = { ...query, data: base({ issues: { total: 26, read: 22, halfRead: 2, unread: 1, cannotRead: 1, noWords: 0 } }) };
    const { host, onRead } = mount();
    expect(host.textContent).toContain("2 issues were only half read");
    expect(host.textContent).toContain("without touching the other 22");
    act(() => button(host, "Finish 2 issues")!.click());
    act(() => (Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Finish 2 issues") as HTMLButtonElement).click());
    expect(onRead).toHaveBeenCalledWith("incomplete");
  });

  it("★no rate-card price means nothing is offered to read, never a free or 0 Peaks button", () => {
    query = { ...query, data: base({ readPeaksEach: null }) };
    const { host } = mount();
    const read = button(host, "Read 3 issues")!;
    expect(read.disabled).toBe(true);
    expect(host.textContent).not.toContain("0 Peaks");
  });

  it("a viewer cannot read; the reason is shown", () => {
    roleNote = "Viewers can't read issues.";
    const { host } = mount();
    expect(button(host, "Read 3 issues")!.disabled).toBe(true);
    expect(host.textContent).toContain("Viewers can't read issues.");
  });

  it("an issue going out shows with a way to check it", () => {
    query = { ...query, data: base({ waiting: { ideaId: "idea1", title: "December spice notes", at: "2026-12-21T18:00:00Z" } }) };
    const { host } = mount();
    expect(host.textContent).toContain("December spice notes goes out");
    const check = Array.from(host.querySelectorAll("a")).find((a) => a.textContent === "Check it");
    expect(check?.getAttribute("href")).toBe("/dashboard/strategist/idea1");
  });

  it("use these again lists the issue with its rating and a Reuse button that opens the writing sheet for that issue", () => {
    const { host, onReuse } = mount();
    expect(host.textContent).toContain("Ad rating 8 of 10");
    act(() => button(host, "Reuse")!.click());
    expect(onReuse).toHaveBeenCalledWith("i1");
  });
});
