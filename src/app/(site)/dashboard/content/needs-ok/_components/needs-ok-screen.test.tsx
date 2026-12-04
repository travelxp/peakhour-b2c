// @vitest-environment jsdom
/**
 * Needs your OK (T2): one list beside a detail. Rows from every group, an unreadable group is named (never dropped), kinds decided elsewhere say where,
 * and the empty state says nothing is waiting and links to New post.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { NeedsOk, NeedsOkGroup, NeedsOkItem } from "@/hooks/use-needs-ok";

const h = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/lib/api", () => ({ api: { get: h.get }, API_BASE_URL: "https://api.example" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/dashboard/content/needs-ok", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/content/auto-write-card", () => ({ AutoWriteCard: () => null }));

const { NeedsOkScreen, POST_SOMETHING_HREF, expiresOn, autoWriteText } = await import("./needs-ok-screen");

const item = (over: Partial<NeedsOkItem> & Pick<NeedsOkItem, "id" | "title" | "href">): NeedsOkItem => ({
  source: "scheduled_posts",
  holdsWork: true,
  why: "Waiting for you.",
  createdAt: null,
  channel: "",
  ...over,
});
const group = (over: Partial<NeedsOkGroup> & Pick<NeedsOkGroup, "source" | "label">): NeedsOkGroup => ({
  holdsWork: true,
  count: over.items?.length ?? 0,
  items: [],
  failed: false,
  ...over,
});
const answer = (sources: NeedsOkGroup[]): NeedsOk => ({
  total: sources.reduce((n, s) => n + s.count, 0),
  workTotal: sources.filter((s) => s.holdsWork).reduce((n, s) => n + s.count, 0),
  sources,
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  h.get.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NeedsOkScreen />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("NeedsOkScreen", () => {
  it("lists rows from every group in one list, the first one open in the detail", async () => {
    h.get.mockResolvedValue(
      answer([
        group({ source: "scheduled_posts", label: "Posts to approve", items: [item({ id: "1", title: "Launch day", href: "/dashboard/content/linkedin" })] }),
        group({ source: "tiktok_choices", label: "Choose how to post on TikTok", items: [item({ id: "c1", source: "tiktok_choices", title: "Fresh loaves", why: "Choose who can watch it.", href: "/dashboard/content/tiktok?post=c1" })] }),
        group({ source: "news", label: "News drafts" }),
      ]),
    );
    await mount();
    const rows = [...container.querySelectorAll('[data-slot="queue-split"] ul button')].map((b) => b.textContent ?? "");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain("Launch day");
    // work decided here comes first; the TikTok choice is decided in TikTok and sorted last
    expect(rows[1]).toContain("Fresh loaves");
    expect(container.querySelector('section[aria-label="Launch day"]')).not.toBeNull();
    const open = [...container.querySelectorAll("a")].find((a) => a.textContent === "Review");
    expect(open?.getAttribute("href")).toBe("/dashboard/content/linkedin");
    expect(h.get).toHaveBeenCalledTimes(1);
  });

  it("names an unread group instead of saying nothing is waiting", async () => {
    h.get.mockResolvedValue(answer([group({ source: "tiktok_choices", label: "Choose how to post on TikTok", failed: true })]));
    await mount();
    expect(container.textContent).toContain("choose how to post on tiktok");
    expect(container.textContent).toContain("not counted here");
    expect(container.textContent).not.toContain("Nothing is waiting for your OK");
  });

  it("says where a kind decided in another pillar is decided", async () => {
    h.get.mockResolvedValue(answer([group({ source: "studio_shortlist", label: "Designs you liked", holdsWork: false, items: [item({ id: "6", source: "studio_shortlist", holdsWork: false, title: "Heart", href: "/dashboard/studio/shortlist" })] })]));
    await mount();
    expect(container.textContent).toContain("Decided in Studio, not here");
  });

  it("★an automatic draft shows when it expires and that Peakhour wrote it, and why", async () => {
    h.get.mockResolvedValue(
      answer([
        group({
          source: "ideas",
          label: "Ideas",
          items: [item({ id: "a", source: "ideas", title: "Monday ideas", href: "/dashboard/strategist/a", expiresAt: "2026-11-30T12:00:00.000Z", autoWrite: { job: "weekly_plan", label: "Peakhour wrote this", reason: "your weekly plan" } })],
        }),
      ]),
    );
    await mount();
    expect(container.querySelector('[data-testid="needs-ok-auto-write"]')?.textContent).toBe("Peakhour wrote this from your weekly plan");
    expect(container.textContent).toContain(`Expires ${expiresOn("2026-11-30T12:00:00.000Z")}`);
  });

  it("autoWriteText: the label then the reason, and only the label when the reason is empty", () => {
    expect(autoWriteText({ label: "Peakhour wrote this", reason: "your best recent post" })).toBe("Peakhour wrote this from your best recent post");
    expect(autoWriteText({ label: "Peakhour wrote this", reason: "  " })).toBe("Peakhour wrote this");
  });

  it("★expiresOn reads the date on the VIEWER's calendar: one instant is two different days on two sides of the date line", () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    const instant = "2026-11-30T12:00:00.000Z";
    zone.mockReturnValue({ timeZone: "Pacific/Kiritimati" } as Intl.ResolvedDateTimeFormatOptions);
    const east = expiresOn(instant);
    zone.mockReturnValue({ timeZone: "Pacific/Pago_Pago" } as Intl.ResolvedDateTimeFormatOptions);
    const west = expiresOn(instant);
    zone.mockRestore();
    expect(east).not.toBe(west);
    expect(expiresOn("not a date")).toBeNull();
  });

  it("says nothing is waiting and links to the Create page when every group is empty", async () => {
    h.get.mockResolvedValue(answer([group({ source: "scheduled_posts", label: "Posts to approve" })]));
    await mount();
    expect(container.textContent).toContain("Nothing is waiting for your OK");
    const post = [...container.querySelectorAll("a")].find((a) => a.textContent === "New post");
    expect(post?.getAttribute("href")).toBe("/dashboard/content/create");
    expect(POST_SOMETHING_HREF).toBe("/dashboard/content/create");
  });

  it("names a group it could not read and still lists the rest", async () => {
    h.get.mockResolvedValue(
      answer([
        group({ source: "plans", label: "Planned posts", failed: true }),
        group({ source: "news", label: "News drafts", items: [item({ id: "3", source: "news", title: "Rates held", href: "/dashboard/content/plan/news" })] }),
      ]),
    );
    await mount();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("planned posts");
    expect(container.textContent).toContain("Rates held");
  });

  it("shows a retry when the page itself fails to load", async () => {
    h.get.mockRejectedValue(new Error("boom"));
    await mount();
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Nothing is waiting");
  });

  it("Show more asks the api for the next page of that source only", async () => {
    const first = Array.from({ length: 2 }, (_, i) => item({ id: `a${i}`, title: `Post ${i}`, href: "/dashboard/content/x" }));
    h.get.mockResolvedValueOnce({ total: 3, workTotal: 3, sources: [{ ...group({ source: "scheduled_posts", label: "Posts to approve", items: first }), count: 3 }] });
    await mount();
    h.get.mockResolvedValueOnce({
      total: 3,
      workTotal: 3,
      sources: [{ ...group({ source: "scheduled_posts", label: "Posts to approve", items: [item({ id: "a1", title: "Post 1", href: "/dashboard/content/x" }), item({ id: "a2", title: "Post 2", href: "/dashboard/content/x" })] }), count: 3 }],
    });
    const button = [...container.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Show"));
    expect(button?.textContent).toBe("Show 1 more posts to approve");
    await act(async () => {
      button!.click();
    });
    expect(h.get).toHaveBeenLastCalledWith("/v1/content/needs-ok", { source: "scheduled_posts", skip: "2", limit: "20" });
    // a row the poll already brought in is never listed twice
    expect(container.querySelectorAll('[data-slot="queue-split"] ul button')).toHaveLength(3);
  });
});
