// @vitest-environment jsdom
/**
 * What happened rows and Running now: who, status and Peaks on every item; confirms open only when pressed; a failure offers the fix that matches its cause;
 * a viewer presses nothing; a second Try again cannot be started. Hooks are replaced; nothing reaches the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ActivityEntryWire } from "@/lib/api/console-home";
import type { Job } from "@/hooks/use-jobs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const retry = vi.fn();
const cancel = vi.fn();
let retrySuccess = false;
vi.mock("@/hooks/use-jobs", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-jobs")>()),
  useRetryJob: () => ({ mutate: retry, isPending: false, isSuccess: retrySuccess }),
  useCancelJob: () => ({ mutate: cancel, isPending: false }),
}));
let groupState: { isError?: boolean; error?: unknown; isLoading?: boolean; isFetching?: boolean; errorUpdatedAt?: number; data?: { items: Array<{ id: string; title: string; at: string; href: string }>; total: number } } = {};
const groupAsked: boolean[] = [];
const groupDays: number[] = [];
vi.mock("@/hooks/use-activity", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-activity")>()),
  useGroupDetail: (_id: string, days: number, enabled: boolean) => (groupAsked.push(enabled), groupDays.push(days), { isFetching: false, errorUpdatedAt: 0, ...groupState, refetch: vi.fn() }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; "aria-label"?: string }) => <a href={href} aria-label={rest["aria-label"]}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { HappenedRow } = await import("./happened-row");
const { RunningCard } = await import("./running-card");
const { ChipGroup } = await import("./activity-filters");

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  retry.mockReset();
  cancel.mockReset();
  retrySuccess = false;
  groupState = {};
  qc = new QueryClient();
  groupAsked.length = 0;
  groupDays.length = 0;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

let qc: QueryClient;
const render = (el: React.ReactElement) => act(() => root.render(<QueryClientProvider client={qc}>{el}</QueryClientProvider>));
const press = (label: string) => act(() => { [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label)!.click(); });
const has = (label: string) => [...host.querySelectorAll("button, a")].some((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);

const done = (over: Partial<ActivityEntryWire> = {}): ActivityEntryWire => ({ id: "job:1", jobId: "1", kind: "job", pillar: "studio", title: "Finished making your previews", href: "/dashboard/studio", linkLabel: "Open", at: "2026-12-01T09:30:00.000Z", outcome: "done", by: "person", byName: "Meera Nair", peaks: 150, ...over });
const failed = (cause: NonNullable<ActivityEntryWire["failure"]>["cause"], fix: NonNullable<ActivityEntryWire["failure"]>["fix"], state: NonNullable<ActivityEntryWire["failure"]>["retry"]["state"] = "available"): ActivityEntryWire =>
  done({ outcome: "failed", title: "Could not finish re-analysing your content library", peaks: 0, by: "peakhour", byName: undefined, failure: { what: "It went wrong.", cause, fix, retry: { state } } });

describe("a finished item", () => {
  it("says who, its status, what it cost and opens its result", () => {
    render(<HappenedRow entry={done()} role="editor" focused={false} />);
    expect(host.textContent).toContain("Finished making your previews");
    expect(host.textContent).toContain("Studio · Meera Nair");
    expect(host.textContent).toContain("150 Peaks");
    expect(host.textContent).toContain("Completed");
    expect(host.querySelector('a[href="/dashboard/studio"]')).not.toBeNull();
  });
  it("a stopped job shows who stopped it and that it was charged in full", () => {
    render(<HappenedRow entry={done({ outcome: "cancelled", stoppedByName: "Tara Sebastian", peaks: 60 })} role="viewer" focused={false} />);
    expect(host.textContent).toContain("Cancelled");
    expect(host.textContent).toContain("stopped by Tara Sebastian");
    expect(host.textContent).toContain("60 Peaks, charged in full as shown when stopping");
  });
});

describe("filter chips", () => {
  const chips = [{ key: "all", label: "All" }, { key: "content", label: "Content" }, { key: "inbox", label: "Inbox" }] as const;
  it("shows a number on the chips that have one, and none on the rest (never a made-up 0)", () => {
    render(<ChipGroup label="Pillar" chips={chips} value="all" onChange={() => {}} counts={{ all: "186", content: "64+" }} />);
    const text = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.startsWith(label))!.textContent;
    expect(text("All")).toBe("All186");
    expect(text("Content")).toBe("Content64+");
    expect(text("Inbox")).toBe("Inbox");
    // the name a screen reader reads: the label, a separator, the number ("or more" for a +), and no bare run-together "Content64"
    const name = (l: string) => [...host.querySelectorAll("button")].find((b) => b.textContent!.startsWith(l))!.getAttribute("aria-label");
    expect(name("All")).toBe("All, 186");
    expect(name("Content")).toBe("Content, 64 or more");
    expect(name("Inbox")).toBeNull();
    expect(host.querySelector('button[aria-pressed="true"]')!.textContent).toContain("All");
  });
});

describe("a grouped row", () => {
  const grouped = (over: Partial<ActivityEntryWire> = {}): ActivityEntryWire =>
    done({ id: "resolved_day:2026-12-01:peakhour", jobId: undefined, kind: "resolved", pillar: "inbox", title: "Answered 14 customer conversations", href: "/dashboard/inbox", linkLabel: "Open Inbox", count: 14, by: "peakhour", byName: undefined, peaks: 15, ...over });
  const summary = () => host.querySelector("details > summary");
  const openRow = () => act(() => { const d = host.querySelector("details") as HTMLDetailsElement; d.open = true; d.dispatchEvent(new Event("toggle")); });
  it("says 'Show the 14' and reads nothing until it is opened", () => {
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(summary()!.textContent).toBe("Show the 14");
    expect(groupAsked.every((a) => a === false)).toBe(true);
    const d = host.querySelector("details") as HTMLDetailsElement;
    act(() => { d.open = true; d.dispatchEvent(new Event("toggle")); });
    expect(groupAsked.at(-1)).toBe(true);
  });
  it("asks for the group in the same window the list is read in", () => {
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} days={7} />);
    expect(groupDays.every((d) => d === 7)).toBe(true);
  });
  it("lists each conversation with its own Open to Inbox, and says how many more there are", () => {
    groupState = { data: { items: [{ id: "a", title: "Lakshmi R. · delivery date", at: "x", href: "/dashboard/inbox" }, { id: "b", title: "Arun K. · is it eggless?", at: "x", href: "/dashboard/inbox" }], total: 14 } };
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.textContent).toContain("Lakshmi R. · delivery date");
    expect(host.textContent).toContain("and 12 more in Inbox.");
    expect(host.querySelectorAll('details a[href="/dashboard/inbox"]')).toHaveLength(2);
  });
  it("an empty answer says so in a sentence, never a blank box", () => {
    groupState = { data: { items: [], total: 0 } };
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.querySelector("details")!.textContent).toContain("These conversations are no longer marked answered");
    expect(host.querySelectorAll("details li")).toHaveLength(0);
  });
  it("a day that has left the window says so, offers no Try again, and reloads the list (not the open groups)", () => {
    groupState = { isError: true, error: new ApiError("NOT_FOUND", "gone", 404), errorUpdatedAt: Date.now() + 5_000 };
    const spy = vi.spyOn(qc, "invalidateQueries");
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    openRow();
    expect(host.querySelector("details")!.textContent).toContain("This day is no longer in the window.");
    expect(host.querySelector("details")!.textContent).not.toContain("Try again");
    expect(spy).toHaveBeenCalled();
    const opts = spy.mock.calls[0]![0] as unknown as { predicate: (q: { queryKey: unknown[] }) => boolean };
    expect(opts.predicate({ queryKey: ["activity", "b", "all"] })).toBe(true);
    expect(opts.predicate({ queryKey: ["activity", "b", "group", "x"] })).toBe(false);
  });
  it("a 404 met while the row is closed (a page load) says nothing and reloads nothing: no mount-triggered reloads", () => {
    groupState = { isError: true, error: new ApiError("NOT_FOUND", "gone", 404), errorUpdatedAt: Date.now() + 5_000 };
    const spy = vi.spyOn(qc, "invalidateQueries");
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.textContent).not.toContain("no longer in the window");
    expect(spy).not.toHaveBeenCalled();
  });
  it("a 404 that is older than the moment the row was opened (a cached one) is not a fresh fact: no message, no reload", () => {
    groupState = { isError: true, error: new ApiError("NOT_FOUND", "gone", 404), errorUpdatedAt: 1 };
    const spy = vi.spyOn(qc, "invalidateQueries");
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    openRow();
    expect(host.textContent).not.toContain("no longer in the window");
    expect(spy).not.toHaveBeenCalled();
  });
  it("a failed background refetch keeps the list that was loaded (the error shows only when there is nothing to show)", () => {
    groupState = { isError: true, error: new ApiError("SERVER", "boom", 500), errorUpdatedAt: Date.now() + 5_000, data: { items: [{ id: "a", title: "Lakshmi R. · delivery date", at: "x", href: "/dashboard/inbox" }], total: 1 } };
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    openRow();
    expect(host.textContent).toContain("Lakshmi R. · delivery date");
    expect(host.textContent).not.toContain("We couldn't load these");
  });
  it("items the list could not show but Inbox still holds say 'N more in Inbox', never 'no longer marked answered'", () => {
    groupState = { data: { items: [], total: 5 } };
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.querySelector("details")!.textContent).toContain("5 more in Inbox.");
    expect(host.querySelector("details")!.textContent).not.toContain("no longer marked answered");
  });
  it("any OTHER failure still offers Try again and reloads nothing", () => {
    groupState = { isError: true, error: new ApiError("SERVER", "boom", 500) };
    const spy = vi.spyOn(qc, "invalidateQueries");
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.querySelector("details")!.textContent).toContain("Try again");
    expect(spy).not.toHaveBeenCalled();
  });
  it("each Open names its conversation for a screen reader", () => {
    groupState = { data: { items: [{ id: "a", title: "Lakshmi R. · delivery date", at: "x", href: "/dashboard/inbox" }], total: 1 } };
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.querySelector('details a[aria-label="Open Lakshmi R. · delivery date"]')).not.toBeNull();
  });
  it("a failed read says so with a Try again; it is never an empty list", () => {
    groupState = { isError: true };
    render(<HappenedRow entry={grouped()} role="viewer" focused={false} />);
    expect(host.textContent).toContain("We couldn't load these.");
    expect(has("Try again")).toBe(true);
  });
  it("a single answered conversation, or a job, has no list to open", () => {
    render(<HappenedRow entry={grouped({ count: 1 })} role="viewer" focused={false} />);
    expect(host.querySelector("details")).toBeNull();
    act(() => root.render(<HappenedRow entry={done()} role="viewer" focused={false} />));
    expect(host.querySelector("details")).toBeNull();
  });
});

describe("a failure", () => {
  it("explains itself and says it was not charged", () => {
    render(<HappenedRow entry={failed("ours", { kind: "none", href: null })} role="editor" focused={false} />);
    expect(host.textContent).toContain("What went wrong: It went wrong.");
    expect(host.textContent).toContain("not charged");
  });
  it("offers the fix that matches the cause", () => {
    render(<HappenedRow entry={failed("connection", { kind: "reconnect", href: "/dashboard/integrations" })} role="editor" focused={false} />);
    expect(host.querySelector('a[href="/dashboard/integrations"]')!.textContent).toBe("Reconnect");
    act(() => root.render(<HappenedRow entry={failed("peaks", { kind: "add_peaks", href: "/dashboard/peaks" })} role="editor" focused={false} />));
    expect(host.querySelector('a[href="/dashboard/peaks"]')!.textContent).toBe("Add Peaks");
    act(() => root.render(<HappenedRow entry={failed("ours", { kind: "open", href: "/dashboard/commerce/pricing" }, "unavailable")} role="editor" focused={false} />));
    expect(host.querySelector('a[href="/dashboard/commerce/pricing"]')!.textContent).toBe("Open the page");
    expect(has("Try again")).toBe(false);
  });
  it("Try again opens its box only when pressed, and runs it once on confirm", () => {
    render(<HappenedRow entry={failed("busy", { kind: "none", href: null })} role="editor" focused={false} />);
    expect(host.querySelector('[data-slot="confirm-action"]')).toBeNull();
    press("Try again");
    expect(host.querySelector('[data-slot="confirm-action"]')).not.toBeNull();
    expect(host.textContent).toContain("pressing twice still runs it once");
    expect(host.textContent).toContain("Try again once. You are only charged if it works.");
    expect(retry).not.toHaveBeenCalled();
    act(() => { [...host.querySelectorAll('[data-slot="confirm-action"] button')].find((b) => b.textContent === "Try again")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(retry).toHaveBeenCalledTimes(1);
    expect(retry.mock.calls[0]![0]).toBe("1");
  });
  it("once the api says it was tried again, a local success does not override it", () => {
    retrySuccess = true;
    render(<HappenedRow entry={failed("busy", { kind: "none", href: null }, "finished")} role="editor" focused={false} />);
    expect(host.textContent).toContain("Tried again");
    expect(host.textContent).not.toContain("Trying again");
    retrySuccess = false;
  });
  it("a failed run the api says WAS charged is shown as charged, and the box does not promise 'not charged'", () => {
    const e = failed("busy", { kind: "none", href: null });
    render(<HappenedRow entry={{ ...e, peaks: 120 }} role="editor" focused={false} />);
    expect(host.textContent).toContain("120 Peaks charged");
    expect(host.textContent).not.toContain("not charged");
    press("Try again");
    expect(host.textContent).toContain("The failed try was charged 120 Peaks");
    expect(host.textContent).not.toContain("only charged if it works");
  });
  it("a viewer sees no Try again", () => {
    render(<HappenedRow entry={failed("busy", { kind: "none", href: null })} role="viewer" focused={false} />);
    expect(has("Try again")).toBe(false);
  });
  it("a retry already running replaces the button with when it started; one already made says so", () => {
    const running = failed("busy", { kind: "none", href: null }, "running");
    running.failure!.retry.startedAt = "2026-12-01T10:51:00.000Z";
    render(<HappenedRow entry={running} role="editor" focused={false} />);
    expect(has("Try again")).toBe(false);
    expect(host.textContent).toMatch(/Trying again · started \d\d:\d\d/);
    act(() => root.render(<HappenedRow entry={failed("busy", { kind: "none", href: null }, "finished")} role="editor" focused={false} />));
    expect(host.textContent).toContain("Tried again");
    expect(has("Try again")).toBe(false);
  });
  it("after the press succeeds the button is gone, so a second press cannot start a second run", () => {
    retrySuccess = true;
    render(<HappenedRow entry={failed("busy", { kind: "none", href: null })} role="editor" focused={false} />);
    expect(has("Try again")).toBe(false);
    expect(host.textContent).toContain("Trying again");
  });
});

const running = (over: Partial<Job> = {}): Job => ({ _id: "j1", kind: "creative_previews", status: "running", displayName: "Making 4 image previews", cancelRequested: false, createdAt: "2026-12-01T10:40:00.000Z", pillar: "studio", by: "person", byName: "Meera Nair", peaks: 240, progress: { totalUnits: 4, processedUnits: 1 }, ...over });

describe("Running now", () => {
  it("shows who, how far and the price, and Stop opens its box only when pressed", () => {
    render(<RunningCard jobs={[running()]} role="editor" focusJobId={null} />);
    expect(host.textContent).toContain("Studio · Meera Nair");
    expect(host.textContent).toContain("1 of 4 done");
    expect(host.textContent).toContain("240 Peaks");
    expect(host.querySelector('[data-slot="confirm-action"]')).toBeNull();
    press("Stop Making 4 image previews");
    const box = host.querySelector('[data-slot="confirm-action"]')!;
    expect(box.textContent).toContain("Stop “Making 4 image previews”?");
    expect(box.textContent).toContain("Stopping costs nothing extra, but the 240 Peaks for this job are charged whether you stop it or it finishes.");
    expect(box.textContent).toContain("What is already done is kept");
    expect(cancel).not.toHaveBeenCalled();
  });
  it("confirming stops that job; Keep running closes the box and stops nothing", () => {
    render(<RunningCard jobs={[running()]} role="admin" focusJobId={null} />);
    press("Stop Making 4 image previews");
    act(() => { [...host.querySelectorAll('[data-slot="confirm-action"] button')].find((b) => b.textContent === "Keep running")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(host.querySelector('[data-slot="confirm-action"]')).toBeNull();
    expect(cancel).not.toHaveBeenCalled();
    press("Stop Making 4 image previews");
    act(() => { [...host.querySelectorAll('[data-slot="confirm-action"] button')].find((b) => b.textContent === "Stop it")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(cancel.mock.calls[0]![0]).toBe("j1");
  });
  it("a viewer sees the job but no Stop; an editor cannot stop Peakhour's own job", () => {
    render(<RunningCard jobs={[running()]} role="viewer" focusJobId={null} />);
    expect(has("Stop Making 4 image previews")).toBe(false);
    act(() => root.render(<RunningCard jobs={[running({ by: "peakhour" })]} role="editor" focusJobId={null} />));
    expect(has("Stop Making 4 image previews")).toBe(false);
    act(() => root.render(<RunningCard jobs={[running({ by: "peakhour" })]} role="owner" focusJobId={null} />));
    expect(has("Stop Making 4 image previews")).toBe(true);
  });
});
