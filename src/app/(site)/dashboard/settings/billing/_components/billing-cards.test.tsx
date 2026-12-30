/**
 * Settings > Billing cards, round 3: a Shopify-billed subscription offers NO cancel anywhere (not on an add-on, and the page's own button is hidden on `billedBy`), and says where to cancel;
 * a failed payment-method read is an error with a way to retry AND the support link.
 */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SubscriptionCardView } from "@/lib/api/billing-settings";

const h = vi.hoisted(() => ({ method: { isError: false, data: undefined as unknown, refetch: vi.fn() } }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatDate: (d: string) => d, formatDateOrNull: (d: string | null) => d || null, formatNumber: (n: number) => String(n) }) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleAbilities: () => ({ canManage: true, canEdit: true }) }));
vi.mock("@/hooks/use-billing-summary", () => ({ useCancelProduct: () => ({ isPending: false, mutate: vi.fn() }) }));
vi.mock("@/hooks/use-dashboard-org", () => ({ useExtendTrial: () => ({ isPending: false, mutate: vi.fn() }) }));
vi.mock("@/lib/api/payment-method", () => ({
  cardParts: () => null,
  usePaymentMethod: () => h.method,
  useReplacePaymentMethod: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const { SubscriptionCard } = await import("./subscription-card");
const { PaymentMethodCard } = await import("./payment-method-card");

const card = (over: Partial<SubscriptionCardView> = {}): SubscriptionCardView => ({
  plan: { status: "active", name: "Suite", amount: 4999, currency: "INR", interval: "month", renewsAt: "2027-01-05T00:00:00Z", trialEndsAt: null, trialEndedAt: null, cancelAtPeriodEnd: false, endsAt: null, includedPeaks: 1000, channel: "shopify" },
  cancelProductKey: "suite",
  billedBy: "shopify",
  startedAt: null,
  trialEndedAt: null,
  includes: { peaks: 1000, driveGb: 10, seats: 3 },
  addOns: [{ productKey: "drive_100gb", name: "Extra Drive", state: "active", endsAt: null, billedBy: "shopify" }],
  canCancel: true,
  ...over,
});
const draw = (c: SubscriptionCardView) => renderToStaticMarkup(<SubscriptionCard card={c} summary={undefined} selfServeExtensionUsed={false} onChange={() => undefined} onChanged={() => undefined} />);

describe("the Subscription card for a Shopify-billed subscription", () => {
  it("says where to cancel and shows no Cancel button on an add-on", () => {
    const html = draw(card());
    expect(html).toContain("Shopify bills this subscription");
    expect(html).toContain("Shopify admin");
    expect(html).not.toMatch(/>Cancel</);
  });
  it("a web-billed add-on keeps its Cancel button even on a Shopify-billed plan", () => {
    const html = draw(card({ addOns: [{ productKey: "x", name: "Extra seats", state: "active", endsAt: null, billedBy: "web" }] }));
    expect(html).toMatch(/>Cancel</);
  });
  it("a web-billed add-on keeps its Cancel button", () => {
    const html = draw(card({ billedBy: "web", plan: { ...card().plan, channel: "web" }, addOns: [{ productKey: "drive_100gb", name: "Extra Drive", state: "active", endsAt: null, billedBy: "web" }] }));
    expect(html).toMatch(/>Cancel</);
  });
});

describe("the Subscription card while an approved price change waits for its day", () => {
  const ending = card({ billedBy: "web", plan: { ...card().plan, channel: "web", endsAt: "2027-01-22T00:00:00Z" }, addOns: [] });
  const approved = { productKey: "suite" };
  const drawApproved = (c: SubscriptionCardView, a?: typeof approved) => renderToStaticMarkup(<SubscriptionCard card={c} approved={a} summary={undefined} selfServeExtensionUsed={false} onChange={() => undefined} onChanged={() => undefined} />);
  it("★says it renews, not that the subscription is ending", () => {
    const html = drawApproved(ending, approved);
    expect(html).toContain("renews 2027-01-05");
    expect(html).not.toContain("does not renew");
    expect(html).not.toContain(">Ending<");
  });
  it("any other ending line still says so", () => {
    expect(drawApproved(ending)).toContain("does not renew");
    expect(drawApproved(ending, { ...approved, productKey: "other" })).toContain("does not renew");
  });
});

describe("the payment method card", () => {
  it("a failed read shows the error with Retry and the support link", () => {
    h.method = { isError: true, data: undefined, refetch: vi.fn() };
    const html = renderToStaticMarkup(<PaymentMethodCard fallbackGateway={null} fallbackStatus={null} shopify={false} />);
    expect(html).toMatch(/Retry|Try again/);
    expect(html).toContain("mailto:hello@peakhour.ai");
  });
  it("a read that worked and can be replaced shows no support link", () => {
    h.method = { isError: false, data: { canReplace: true, card: null, method: null }, refetch: vi.fn() };
    const html = renderToStaticMarkup(<PaymentMethodCard fallbackGateway={null} fallbackStatus={null} shopify={false} />);
    expect(html).not.toContain("mailto:hello@peakhour.ai");
  });
});
