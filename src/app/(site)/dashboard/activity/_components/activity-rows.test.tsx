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

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const retry = vi.fn();
const cancel = vi.fn();
let retrySuccess = false;
vi.mock("@/hooks/use-jobs", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-jobs")>()),
  useRetryJob: () => ({ mutate: retry, isPending: false, isSuccess: retrySuccess }),
  useCancelJob: () => ({ mutate: cancel, isPending: false }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { HappenedRow } = await import("./happened-row");
const { RunningCard } = await import("./running-card");

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  retry.mockReset();
  cancel.mockReset();
  retrySuccess = false;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (el: React.ReactElement) => act(() => root.render(el));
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
