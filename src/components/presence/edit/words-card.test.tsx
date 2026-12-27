import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/** Presence > Listing "Suggest wording · free": the button says what the rate card says. Rendered for real with the hooks it reads stubbed. */
const st = vi.hoisted(() => ({ cost: { state: "free" } as { state: string; peaks?: number; upTo?: boolean } }));
vi.mock("@/components/dashboard/action-cost", () => ({ useActionCost: () => st.cost }));
vi.mock("@/hooks/use-credits", () => ({ CREDITS_KEY: "credits" }));
vi.mock("@/hooks/use-presence-edit", () => ({
  useUncoveredWords: () => ({ isPending: false, isError: false, data: { state: "ready", terms: [{ term: "gift hamper delivery kerala", searches: 40 }] } }),
  useEditCapabilities: () => ({ data: { can: { propose: true, approve: true } } }),
  usePresenceEditMutations: () => ({ propose: { mutate() {}, isPending: false, isError: false } }),
  useSuggestDescription: () => ({ mutate() {}, isPending: false, isError: false }),
}));
const { WordsCard } = await import("@/components/presence/edit/words-card");

const html = () => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(WordsCard, { listingId: "l1", network: "net", label: "Acme" })));

describe("Suggest wording shows the rate card's word", () => {
  it("★★★a free row reads 'Suggest wording · free' (the drawn text)", () => {
    st.cost = { state: "free" };
    const h = html();
    expect(h).toContain("Suggest wording · free");
    expect(h).not.toContain("Peaks");
  });
  it("a retuned (priced) row shows its Peaks, so a price is never hidden", () => {
    st.cost = { state: "priced", peaks: 5, upTo: false };
    expect(html()).toContain("Suggest wording · 5 Peaks");
  });
  it("an unreadable price disables the button rather than guessing", () => {
    st.cost = { state: "unknown" };
    const h = html();
    expect(h).toContain("Suggest wording");
    expect(h).toMatch(/disabled[^>]*>Suggest wording/);
  });
});
