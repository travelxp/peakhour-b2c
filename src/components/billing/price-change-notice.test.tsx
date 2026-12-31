// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { MerchantPriceChange } from "@/lib/price-change";

const h = vi.hoisted(() => ({ canManage: true as boolean | undefined, post: vi.fn(), modal: null as null | { onSuccess: () => void; onOpenChange: (o: boolean) => void; checkout: unknown }, seen: vi.fn() }));
vi.mock("@/lib/api", () => ({
  api: { post: h.post },
  ApiError: class extends Error {
    constructor(public code: string, message: string) {
      super(message);
    }
  },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({}) }));
vi.mock("@/hooks/use-role-abilities", () => ({ useRoleAbilities: () => ({ canManage: h.canManage }) }));
vi.mock("@/hooks/use-seen-when-visible", () => ({ useSeenWhenVisible: (id: string, seen: boolean) => (h.seen(id, seen), () => {}) }));
vi.mock("@/hooks/use-locale", () => ({ useLocale: () => ({ formatNumber: (n: number, o?: Intl.NumberFormatOptions) => new Intl.NumberFormat("en-IN", o).format(n) }) }));
vi.mock("@/components/upgrade/payment-modal-lazy", () => ({
  PaymentModal: (p: NonNullable<typeof h.modal>) => {
    h.modal = p;
    return p.checkout ? <i data-slot="provider" /> : null;
  },
}));
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<React.ComponentType<Record<string, unknown>>>) => {
    const Lazy = React.lazy(async () => ({ default: await load() }));
    return function Dynamic(p: Record<string, unknown>) {
      return (
        <React.Suspense fallback={null}>
          <Lazy {...p} />
        </React.Suspense>
      );
    };
  },
}));
const { PriceChangeNotice } = await import("./price-change-notice");
const { ApiError } = (await import("@/lib/api")) as unknown as { ApiError: new (code: string, message: string) => Error };

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rise: MerchantPriceChange = {
  id: "m1", productKey: "suite", planKey: "suite", planName: "Peakhour Suite", change: "rise", state: "needs_approval", currency: "INR", interval: "month", fromAmount: 4999, toAmount: 5499,
  effectiveAt: "2027-01-21T20:00:00.000Z", timeZone: "Asia/Kolkata", newFeatures: ["Smart Markdowns"], removedFeatures: [], fromPeaks: null, toPeaks: null, needsApproval: true, canApproveNow: true, approveFrom: null, rail: "razorpay",
  headline: "HEADLINE", today: "TODAY", changesText: "CHANGES", approvalText: "APPROVAL", buttonLabel: "Approve the new price", seen: false,
};

let root: Root;
let box: HTMLElement;
const onChanged = vi.fn();
const render = (change: MerchantPriceChange, cancel?: { productKey: string; label: string; open: () => void }) => {
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  act(() => root.render(<PriceChangeNotice change={change} cancel={cancel} onChanged={onChanged} />));
};
const button = (label: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === label);
const press = (label: string) => act(async () => void button(label)!.click());
const text = () => box.textContent ?? "";

beforeEach(() => {
  window.sessionStorage.clear();
  h.canManage = true;
  h.modal = null;
  h.post.mockReset().mockResolvedValue({ gateway: "razorpay", embed: {} });
  onChanged.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("what the merchant sees", () => {
  it("a plan Shopify bills is approved in Shopify: no button here, and it says where", () => {
    render({ ...rise, rail: "shopify" });
    expect(button("Approve the new price")).toBeUndefined();
    expect(text()).toContain("Approve this price from Peakhour in your Shopify admin.");
    expect(button("See what changes")).toBeDefined();
  });

  it("says the api's words and both buttons", () => {
    render(rise);
    expect(text()).toContain("HEADLINE");
    expect(text()).toContain("TODAY");
    expect(text()).toContain("CHANGES");
    expect(text()).toContain("APPROVAL");
    expect(button("Approve the new price")).toBeDefined();
    expect(button("See what changes")).toBeDefined();
    expect(h.seen).toHaveBeenCalledWith("m1", false);
  });
  it("★no approve button when the api says not now", () => {
    render({ ...rise, canApproveNow: false, approveFrom: "2027-01-01T00:00:00Z", approvalText: "You can approve it from 1 January.", buttonLabel: "See what changes" });
    expect(text()).toContain("You can approve it from 1 January.");
    expect([...box.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["See what changes"]);
  });
  it("★an editor is told who can approve, and has no button", () => {
    h.canManage = false;
    render(rise);
    expect(text()).toContain("Only an owner or admin can approve the new price.");
    expect(button("Approve the new price")).toBeUndefined();
  });
  it("while the role is not known there is neither", () => {
    h.canManage = undefined;
    render(rise);
    expect(text()).not.toContain("Only an owner or admin");
    expect(button("Approve the new price")).toBeUndefined();
  });
  it("a rise with no approval has one button", () => {
    render({ ...rise, needsApproval: false, canApproveNow: false, state: "told", approvalText: "", buttonLabel: "See what changes" });
    expect([...box.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["See what changes"]);
    expect(text()).not.toContain("Only an owner");
  });
});

describe("approving", () => {
  it("★the button only opens the provider: nothing says approved or waiting until the person is back", async () => {
    render(rise);
    await press("Approve the new price");
    expect(h.post).toHaveBeenCalledWith("/v1/billing/price-change/m1/approve", {});
    expect(document.querySelector('[data-slot="provider"]')).not.toBeNull();
    expect(text()).not.toContain("Waiting for the payment provider");
    expect(text()).toContain("APPROVAL");
    act(() => h.modal!.onOpenChange(false)); // closed without finishing
    expect(text()).not.toContain("Waiting for the payment provider");
    expect(button("Approve the new price")!.disabled).toBe(false);
  });
  it("back from the provider it waits, and offers no second approval", async () => {
    render(rise);
    await press("Approve the new price");
    act(() => {
      h.modal!.onSuccess();
      h.modal!.onOpenChange(false);
    });
    expect(text()).toContain("Waiting for the payment provider to confirm");
    expect(text()).not.toContain("APPROVAL");
    expect(button("Approve the new price")).toBeUndefined();
    expect(onChanged).toHaveBeenCalled();
    act(() => root.render(<PriceChangeNotice change={{ ...rise, state: "approved", needsApproval: false, canApproveNow: false, approvalText: "" }} onChanged={onChanged} />));
    expect(text()).not.toContain("Waiting for the payment provider");
  });
  it("shows the api's refusal and reads again", async () => {
    h.post.mockRejectedValue(new ApiError("TOO_CLOSE", "Your renewal is too close to change now."));
    render(rise);
    await press("Approve the new price");
    expect(box.querySelector('[role="alert"]')!.textContent).toBe("Your renewal is too close to change now.");
    expect(onChanged).toHaveBeenCalled();
  });
  it("one press starts one checkout", async () => {
    let answer!: (v: unknown) => void;
    h.post.mockReturnValue(new Promise((r) => (answer = r)));
    render(rise);
    const b = button("Approve the new price")!;
    await act(async () => {
      b.click();
      b.click();
    });
    expect(h.post).toHaveBeenCalledTimes(1);
    await act(async () => answer({ gateway: "razorpay", embed: {} }));
  });
});

describe("cancelling, where that is how a change is avoided", () => {
  const cut: MerchantPriceChange = { ...rise, change: "same", needsApproval: false, canApproveNow: false, state: "told", removedFeatures: ["Old thing"], fromPeaks: 10000, toPeaks: 8000, toAmount: 4999, approvalText: "", buttonLabel: "See what changes", changesText: "Your plan will include 8,000 Peaks a month instead of 10,000 from 22 January." };
  it("offers the page's own cancel, for the line it cancels only", () => {
    const open = vi.fn();
    render(cut, { productKey: "suite", label: "Cancel subscription", open });
    act(() => button("Cancel subscription")!.click());
    expect(open).toHaveBeenCalled();
    act(() => root.render(<PriceChangeNotice change={cut} cancel={{ productKey: "other", label: "Cancel subscription", open }} onChanged={onChanged} />));
    expect(button("Cancel subscription")).toBeUndefined();
  });
  it("not beside a price to approve", () => {
    render(rise, { productKey: "suite", label: "Cancel subscription", open: () => {} });
    expect(button("Cancel subscription")).toBeUndefined();
  });
  it("both Peaks amounts carry the icon", () => {
    render(cut);
    expect(box.querySelectorAll('[data-slot="peaks-amount"]')).toHaveLength(2);
  });
  it("See what changes: the two plans side by side, on the business's day", async () => {
    render(cut);
    await press("See what changes");
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    });
    const sides = [...document.querySelectorAll('[role="dialog"] section')].map((s) => s.textContent);
    // 20:00 UTC on the 21st is the 22nd in the business's zone
    expect(sides).toEqual(["Today₹4,999.00 a month10,000 Peaks a month", "From 22 January₹4,999.00 a month8,000 Peaks a month"]);
    const dialog = document.querySelector('[role="dialog"]')!.textContent;
    expect(dialog).toContain("New in your planSmart Markdowns");
    expect(dialog).toContain("No longer in your planOld thing");
  });
});
