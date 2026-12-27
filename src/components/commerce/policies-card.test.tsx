import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ asked: [] as Array<string | null>, policies: {} as Record<string, unknown> }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/hooks/use-kb-lists", () => ({ useKbEntryCount: () => ({ data: 12 }) }));
vi.mock("@/hooks/use-knowledge-base", () => ({
  useKbPolicies: () => ({ isPending: false, isError: false, data: { policies: h.policies } }),
  // each entry read by id: the text is a function of the id alone, and the card never reads a list
  useKbEntry: (id: string | null) => {
    h.asked.push(id);
    return { data: id ? { entry: { content: `Words of ${id}` } } : undefined };
  },
  useKbEntries: () => {
    throw new Error("the card must not read the list");
  },
}));
vi.mock("@/components/console/page-states", () => ({ ErrorState: () => <p>error</p> }));

const { PoliciesCard } = await import("./policies-card");

const row = (id: string, markets: string[], entry: string | null, status = "active") => ({ id, policyType: "returns", status, markets, marketKey: markets.join(","), facts: {}, factSources: [], activeEntryId: entry });

beforeEach(() => {
  h.asked = [];
  h.policies = {};
});

describe("What it knows", () => {
  it("reads a live policy's words by id, from the every-market row, not from a page of entries", () => {
    h.policies = { returns: [row("r1", ["IN"], "e-in"), row("r2", [], "e-all")] };
    const out = renderToStaticMarkup(<PoliciesCard />);
    expect(out).toContain("Words of e-all");
    expect(out).not.toContain("Words of e-in");
    expect(h.asked).toEqual(["e-all"]);
  });

  it("a policy older than any list page still shows its words (the read is by id)", () => {
    h.policies = { shipping: [row("s1", [], "e-very-old")] };
    expect(renderToStaticMarkup(<PoliciesCard />)).toContain("Words of e-very-old");
  });

  it("names the market(s) next to the words of a policy that is only for some markets", () => {
    h.policies = { returns: [row("r1", ["IN", "GB"], "e-in")] };
    const out = renderToStaticMarkup(<PoliciesCard />);
    expect(out).toContain("For IN, GB: ");
    expect(out).toContain("Words of e-in");
  });

  it("an every-market policy names no market", () => {
    h.policies = { returns: [row("r2", [], "e-all")] };
    expect(renderToStaticMarkup(<PoliciesCard />)).not.toContain("For ");
  });
});
