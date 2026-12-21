import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Broadcast } from "@/lib/wa-marketing";
import type { PromoDraft } from "@/lib/api/commerce-console";

// Pure views over their data: every hook is replaced, so nothing reaches the api or the auth provider.
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null, reset: vi.fn() };
vi.mock("@/hooks/use-wa-marketing", () => ({
  useSaveWaSettings: () => idle,
  useWaOverview: () => ({}),
  useBroadcasts: () => ({}),
  useCancelBroadcast: () => idle,
  useCreateBroadcast: () => idle,
  usePreviewBroadcast: () => idle,
  useWaProducts: () => ({ data: [] }),
  useWaTemplates: () => ({ isPending: false, isError: false, data: { templates: [{ name: "hampers", language: "en", body: "Hi, {{1}} ships until {{2}}.", slots: 2 }] } }),
}));
vi.mock("@/hooks/use-promo-ai", () => ({ usePromoPreview: () => idle }));
vi.mock("@/hooks/use-commerce-console", () => ({
  useDeletePromoDraft: () => idle,
  usePromoDrafts: () => ({ data: [], isError: false }),
  useRewritePromo: () => idle,
  useSavePromoDraft: () => idle,
  useSendPromoTest: () => idle,
}));
vi.mock("@/hooks/use-commerce-price", () => ({ useCommercePrice: () => 40 }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({
    formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-US", o).format(n),
    formatDate: (d: string) => d,
    formatDateTime: (d: string) => d,
  }),
}));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/commerce/promos", useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const { Composer, PromoRow, SentTable } = await import("./broadcasts");

const draft: PromoDraft = { id: "d1", name: "Christmas hampers", templateName: "hampers", language: "en", bodyParams: ["Table Story", "17 Dec"], audience: { kind: "purchased_recent", days: 180 }, scheduledFor: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-02T00:00:00Z" };
const counts = { queued: 0, sent: 1180, delivered: 1146, read: 800, replied: 47, failed: 35, skipped: 0, attributedOrders: 9, attributedMinor: 680000, optedOut: 4 };
const sent = (over: Partial<Broadcast> = {}): Broadcast => ({
  id: "b1", name: "15% off Malabar pepper", templateName: "t", message: "m", audience: { kind: "all_opted_in" }, audienceSize: 1180, estimate: { currency: "INR", totalMinor: 93220 },
  feeEstimate: { currency: "INR", minor: 90534, billable: 1146 }, status: "sent", scheduledFor: "2026-12-10T10:00:00.000Z", startedAt: "2026-12-10T10:00:00.000Z", finishedAt: "2026-12-10T11:00:00.000Z", counts, canCancel: false, ...over,
});

describe("the composer, as the detail of a promo", () => {
  const out = renderToStaticMarkup(<Composer ratesAsOf="2026-11-03" blocked={null} initial={draft} onSaved={() => undefined} onDeleted={() => undefined} onSent={() => undefined} />);
  it("shows the audiences as drawn (the five, and the two PROMOAI adds), with the chosen days in the chip", () => {
    for (const w of ["Everyone who agreed", "Bought in the last 180 days", "Bought a product", "Paid cash on delivery", "Never bought", "Bought before, not in 180 days", "Never bought a product"]) expect(out).toContain(w);
  });
  it("shows the approved message with the values dropped in, and the approval badge", () => {
    expect(out).toContain("Hi, Table Story ships until 17 Dec.");
    expect(out).toContain("Message approved by Meta");
  });
  it("says what rewriting does, offers it with its price, and a free test", () => {
    expect(out).toContain("Rewriting sends it back to Meta");
    expect(out).toContain("Rewrite with Peakhour");
    expect(out).toContain("· 40 Peaks");
    expect(out).toContain("Send a test to me");
    expect(out).toContain("· free");
  });
  it("asks before it sends: Send… and a saved draft can be deleted", () => {
    expect(out).toContain("Send…");
    expect(out).toContain("Delete draft");
    expect(out).not.toContain("Send now?"); // the question opens only when pressed
  });
  it("a new promo has no delete and no approval badge until a message is chosen", () => {
    const fresh = renderToStaticMarkup(<Composer ratesAsOf="2026-11-03" blocked={null} initial={null} onSaved={() => undefined} onDeleted={() => undefined} onSent={() => undefined} />);
    expect(fresh).not.toContain("Delete draft");
    expect(fresh).not.toContain("Message approved by Meta");
    expect(fresh).toContain("New promo");
  });
});

describe("the list row and the results table", () => {
  it("a draft row says Draft and that nothing was sent", () => {
    const out = renderToStaticMarkup(<PromoRow it={{ kind: "draft", key: "draft:d1", draft }} />);
    expect(out).toContain("Draft");
    expect(out).toContain("nothing sent");
  });
  it("a sent row says how many it reached and the orders in 7 days", () => {
    const out = renderToStaticMarkup(<PromoRow it={{ kind: "promo", key: "promo:b1", b: sent() }} />);
    expect(out).toContain("Sent to 1,180 · 9 orders within 7 days");
  });
  it("the table has Opted out and an estimate-marked Meta fee, and says last 30 days", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T00:00:00Z"));
    try {
      const out = renderToStaticMarkup(<SentTable rows={[sent()]} currency="INR" />);
      expect(out).toContain("last 30 days");
      expect(out).toContain("Opted out");
      expect(out).toContain("Meta fee");
      expect(out).toContain("estimate");
      expect(out).toContain("15% off Malabar pepper");
    } finally {
      vi.useRealTimers();
    }
  });
  it("older than 30 days is not in the table, and the page says so instead of hiding the section", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-02-01T00:00:00Z"));
    try {
      const out = renderToStaticMarkup(<SentTable rows={[sent()]} currency="INR" />);
      expect(out).toContain("Nothing was sent in the last 30 days");
      expect(out).not.toContain("15% off Malabar pepper");
    } finally {
      vi.useRealTimers();
    }
  });
  it("shows no table at all when nothing was ever sent", () => {
    expect(renderToStaticMarkup(<SentTable rows={[sent({ status: "scheduled", startedAt: null })]} currency="INR" />)).toBe("");
  });
});
