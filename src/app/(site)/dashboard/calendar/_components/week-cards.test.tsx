// @vitest-environment jsdom
/**
 * The Calendar's "This week" and "Gaps" cards: counts from the week on screen, days with nothing planned that are not over, and a way into Plan and Needs your OK.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import type { ScheduledItemDto } from "@/lib/scheduler/types";

vi.mock("next/link", () => ({ default: ({ href, children, ...r }: { href: string; children: unknown }) => <a href={href} {...r}>{children as never}</a> }));

const { WeekCards } = await import("./week-cards");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (over: Partial<ScheduledItemDto>): ScheduledItemDto => ({ _id: Math.random().toString(36), channel: "linkedin", status: "queued", scheduledAtUtc: "2099-01-05T09:30:00.000Z", payloadStale: false, ...over }) as ScheduledItemDto;

let root: Root;
let host: HTMLElement;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
function render(items: ScheduledItemDto[], weekStartLocal: string) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<WeekCards items={items} weekStartLocal={weekStartLocal} tz="UTC" />));
  return host;
}

describe("WeekCards", () => {
  it("counts the week and links the posts that need a person to Needs your OK", () => {
    // a week in 2099, so every day is still to come
    const h = render(
      [item({ status: "published" }), item({ status: "queued", channel: "x" }), item({ status: "needs_action", channel: "facebook", scheduledAtUtc: "2099-01-06T09:30:00.000Z" })],
      "2099-01-05",
    );
    expect(h.textContent).toContain("3 posts on 3 channels");
    expect(h.textContent).toContain("1 published, 1 scheduled");
    expect(h.textContent).toContain("1 post needs your attention");
    expect(h.querySelector('a[href="/dashboard/content/needs-ok"]')).not.toBeNull();
  });
  it("names each empty day still to come and links it to Plan, and says so when none is empty", () => {
    const h = render([item({ scheduledAtUtc: "2099-01-05T09:00:00Z" }), item({ scheduledAtUtc: "2099-01-07T09:00:00Z" })], "2099-01-05");
    expect(h.textContent).toContain("Nothing on Tuesday");
    expect(h.textContent).not.toContain("Nothing on Monday");
    expect(h.querySelector('a[href="/dashboard/content/plan"]')).not.toBeNull();
    act(() => root.unmount());
    host.remove();
    const full = render(Array.from({ length: 7 }, (_, n) => item({ scheduledAtUtc: new Date(Date.UTC(2099, 0, 5 + n, 9)).toISOString()})), "2099-01-05");
    expect(full.textContent).toContain("Every day left this week has a post.");
  });
  it("says nothing is planned for an empty week", () => {
    expect(render([], "2099-01-05").textContent).toContain("No post is scheduled this week.");
  });
});
