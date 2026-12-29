import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PauseNotice as Notice } from "@/hooks/use-pause-notice";

const h = vi.hoisted(() => ({ q: { data: undefined as unknown, isError: false, isFetching: false, refetch: () => {} }, zone: "Asia/Kolkata" as string | null, path: "/dashboard/overview" }));
vi.mock("next/link", () => ({ default: ({ href, children, prefetch: _p, ...r }: { href: string; children: React.ReactNode; prefetch?: boolean }) => <a href={href} {...r}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path }));
vi.mock("@/hooks/use-pause-notice", () => ({ usePauseNotice: () => h.q, useClosePauseNotice: () => ({ isPending: false, mutate: () => {} }) }));
vi.mock("@/hooks/use-business-zone", () => ({ useBusinessZone: () => h.zone }));

const { PauseNotice, sinceWords } = await import("./pause-notice");
const { PauseStrip } = await import("@/components/dashboard/pause-strip");

const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").replace(/ ([.,])/g, "$1").trim();
const show = (data: Notice | undefined, isError = false) => {
  h.q = { ...h.q, data, isError };
};
const paused: Notice = { state: "paused", since: "2026-12-01T05:50:00.000Z", sentence: "Some offers looked wrong, so our team stopped everything while we check." };
const back = (o: Partial<Extract<Notice, { state: "back_on" }>> = {}): Notice => ({ state: "back_on", since: "2026-12-01T10:35:00.000Z", emergencyStop: false, notSent: { posts: 0, campaigns: 0, repeats: 0 }, ...o });

beforeEach(() => {
  h.zone = "Asia/Kolkata";
  h.path = "/dashboard/overview";
});

describe("since when, on the business's clock", () => {
  it("says today, or the day", () => {
    expect(sinceWords("2026-12-01T05:50:00.000Z", "Asia/Kolkata", new Date("2026-12-01T08:00:00Z"))).toBe("Since today, 11:20 am. ");
    expect(sinceWords("2026-12-01T05:50:00.000Z", "Asia/Kolkata", new Date("2026-12-03T08:00:00Z"))).toBe("Since Tue 1 Dec, 11:20 am. ");
  });
  it("★says nothing without a zone or a time", () => {
    expect(sinceWords("2026-12-01T05:50:00.000Z", null)).toBe("");
    expect(sinceWords(null, "Asia/Kolkata")).toBe("");
  });
});

describe("Home's notice", () => {
  it("paused: the sentence, a ticket, and no way to close it", () => {
    show(paused);
    const t = text(<PauseNotice />);
    expect(t).toContain("Peakhour has paused automatic work on your account Since Tue 1 Dec, 11:20 am. Some offers looked wrong, so our team stopped everything while we check.");
    expect(t).toContain("Raise a ticket");
    expect(t).toContain("What this means");
    expect(t).toContain("Waiting work uses no Peaks.");
    expect(t).not.toContain("Close");
  });
  it("back on with nothing missed: one sentence and Close", () => {
    show(back());
    const t = text(<PauseNotice />);
    expect(t).toContain("Work that was waiting has started again.");
    expect(t).toContain("Close");
    expect(t).not.toMatch(/not sent|missed/);
  });
  it("back on: names what was not sent, one or many, with the next step", () => {
    show(back({ notSent: { posts: 2, campaigns: 1, repeats: 1 } }));
    const t = text(<PauseNotice />);
    expect(t).toContain("2 posts were not sent. They were more than a day late. Choose new times");
    expect(t).toContain("1 WhatsApp campaign was not sent. It was more than a day late. See the campaign");
    expect(t).toContain("1 repeating post missed a time. The next one goes out as planned.");
    const html = renderToStaticMarkup(<PauseNotice />);
    expect(html).toContain('href="/dashboard/calendar"');
    expect(html).toContain('href="/dashboard/commerce/promos"');
  });
  it("★never says work has started while the business's own Emergency stop is on", () => {
    show(back({ emergencyStop: true }));
    const t = text(<PauseNotice />);
    expect(t).toContain("Your Emergency stop is still on.");
    expect(t).not.toContain("started again");
  });
  it("★a failed read says so; loading and 'none' draw nothing", () => {
    show(undefined, true);
    expect(text(<PauseNotice />)).toBe("We could not check whether Peakhour has paused automatic work on your account. Try again");
    show(undefined);
    expect(renderToStaticMarkup(<PauseNotice />)).toBe("");
    show({ state: "none" });
    expect(renderToStaticMarkup(<PauseNotice />)).toBe("");
  });
});

describe("the line on every other page", () => {
  it("shows only while paused, and not on Home", () => {
    show(paused);
    expect(renderToStaticMarkup(<PauseStrip />)).toBe("");
    h.path = "/dashboard/calendar";
    expect(text(<PauseStrip />)).toBe("Automatic work is paused by Peakhour. Anything you press yourself still works. See what this means");
    show(back());
    expect(renderToStaticMarkup(<PauseStrip />)).toBe("");
  });
});
