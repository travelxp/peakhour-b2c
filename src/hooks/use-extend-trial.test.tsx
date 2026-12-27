// @vitest-environment jsdom
/**
 * Extending the trial refreshes everything that shows the trial's end: the dashboard org (badge, banner) AND the subscription card on Settings > Billing, wherever the extension was asked for.
 * WHAT ONLY THIS TEST CAN GET WRONG: the banner's "Extend 7 days" leaves the billing card on its old end date.
 */
import { describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";

const h = vi.hoisted(() => ({ invalidated: [] as Array<{ queryKey?: unknown[]; predicate?: (q: { queryKey: unknown[] }) => boolean }>, options: null as null | { onSuccess: () => void } }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: (f: (typeof h.invalidated)[number]) => void h.invalidated.push(f) }),
  useMutation: (o: { onSuccess: () => void }) => {
    h.options = o;
    return {};
  },
  useQuery: () => ({}),
}));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn() }, ApiError: class extends Error {} }));
vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({}) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { useExtendTrial, DASHBOARD_ORG_KEY } = await import("./use-dashboard-org");
const { SUBSCRIPTION_CARD_KEY } = await import("@/lib/api/billing-settings");

describe("useExtendTrial", () => {
  it("★on success it invalidates the dashboard org AND the subscription card", () => {
    const Probe = () => {
      useExtendTrial();
      return null;
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<Probe />));
    h.options!.onSuccess();
    act(() => root.unmount());
    expect(h.invalidated.some((f) => f.predicate?.({ queryKey: [DASHBOARD_ORG_KEY, "o1"] }) === true)).toBe(true);
    expect(h.invalidated.some((f) => JSON.stringify(f.queryKey) === JSON.stringify([SUBSCRIPTION_CARD_KEY]))).toBe(true);
  });
});
