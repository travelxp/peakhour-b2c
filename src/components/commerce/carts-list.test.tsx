import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { CartPage, CartPreview } from "@/lib/wa-marketing";

const list = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const preview = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/hooks/use-wa-marketing", () => ({ useCartList: () => list.value, useCartOptions: () => ({ isPending: false, isError: false, data: { offers: [], zone: "Asia/Kolkata", selected: null } }), useCartPreview: () => preview.value }));
vi.mock("@/hooks/use-locale", () => ({
  useLocale: () => ({ formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-US", o).format(n), formatDateTime: (d: string) => d }),
}));

const { CartsList, CartMessagePreview } = await import("./carts-list");
const { reminderPhrase } = await import("@/lib/wa-marketing");

const row = (over: Record<string, unknown> = {}) => ({
  id: "c1", phone: "+•••••••••210", items: "the Linen shirt and 2 more items", totalMinor: 149900, currency: "INR", leftAt: "2026-12-18T09:00:00.000Z",
  reminders: [{ step: 1, sentAt: "2026-12-18T10:00:00.000Z", status: "read", delayMinutes: 60 }], outcome: "ordered_after_reminder", outcomeLabel: "Ordered after a reminder", reason: null, recoveredAt: null, ...over,
});
const pages = (...p: CartPage[]) => ({ isPending: false, isError: false, data: { pages: p }, hasNextPage: !!p[p.length - 1]!.nextCursor, fetchNextPage: vi.fn(), isFetchingNextPage: false, isFetchNextPageError: false });

describe("the carts list", () => {
  it("shows the masked number, the cart, its total, when it was left, the reminders and what happened, and says reminders stop on an order or STOP", () => {
    list.value = pages({ carts: [row() as never], nextCursor: null });
    const out = renderToStaticMarkup(<CartsList delayMinutes={60} window={{ from: "2026-11-07", to: "2026-12-04" }} />);
    expect(out).toContain("+•••••••••210");
    expect(out).toContain("the Linen shirt and 2 more items");
    expect(out).toContain("1,499.00");
    expect(out).toContain("1 hour: read");
    expect(out).toContain("Ordered · recovered");
    expect(out).toContain("replies STOP");
    expect(out).not.toContain("Show more");
  });

  it("offers Show more when the api gave a cursor, and shows why a cart was not sent", () => {
    list.value = pages({ carts: [row({ outcome: "not_sent", outcomeLabel: "Not sent", reason: "The cart had no phone number.", reminders: [], phone: null, items: null }) as never], nextCursor: "abc" });
    const out = renderToStaticMarkup(<CartsList delayMinutes={60} window={{ from: "2026-11-07", to: "2026-12-04" }} />);
    expect(out).toContain("Show more");
    expect(out).toContain("None sent");
    expect(out).toContain("The cart had no phone number.");
  });

  it("an empty store says when a cart will appear; a failed read says so with Try again, never an empty list", () => {
    list.value = pages({ carts: [], nextCursor: null });
    expect(renderToStaticMarkup(<CartsList delayMinutes={60} window={{ from: "2026-11-07", to: "2026-12-04" }} />)).toContain("No carts in this period");
    list.value = { isPending: false, isError: true, data: undefined, refetch: vi.fn() };
    const out = renderToStaticMarkup(<CartsList delayMinutes={60} window={{ from: "2026-11-07", to: "2026-12-04" }} />);
    expect(out).toContain("Try again");
    expect(out).not.toContain("No carts in this period");
  });

  it("names each reminder's own delivery state", () => {
    expect(reminderPhrase({ step: 2, sentAt: "", status: "failed" })).toBe("Second reminder not delivered");
    expect(reminderPhrase({ step: 1, sentAt: "", status: null })).toBe("First reminder sent");
    expect(reminderPhrase({ step: 1, sentAt: "", status: "queued" })).toBe("First reminder sending");
    expect(reminderPhrase({ step: 2, sentAt: "", status: "skipped" })).toBe("Second reminder not sent");
  });
});

describe("the message preview", () => {
  const p = (over: Partial<CartPreview> = {}): CartPreview => ({ available: true, header: "You left something behind", body: "Hi, Acme here.\nFinish: https://your-store.com/x", footer: "Reply STOP to unsubscribe", buttons: ["Unsubscribe"], note: "A sample.", ...over });
  it("shows the message with its footer and button, and that it is a sample", () => {
    preview.value = { isPending: false, isError: false, data: p() };
    const out = renderToStaticMarkup(<CartMessagePreview />);
    expect(out).toContain("You left something behind");
    expect(out).toContain("Hi, Acme here.");
    expect(out).toContain("Unsubscribe");
    expect(out).toContain("A sample.");
  });
  it("says it is not set up rather than showing nothing", () => {
    preview.value = { isPending: false, isError: false, data: p({ available: false, body: null }) };
    expect(renderToStaticMarkup(<CartMessagePreview />)).toContain("A sample.");
  });
});
