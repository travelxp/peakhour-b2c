import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ q: { isPending: false, isError: false, data: undefined as unknown, refetch: () => {} }, add: { mutate: () => {}, isPending: false, variables: undefined as string | undefined } }));
vi.mock("@/hooks/use-audience-library", () => ({ useSuggestedAudiences: () => h.q, useAddSuggestedAudience: () => h.add }));
vi.mock("@/components/role-fence", () => ({ RoleFence: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const { SuggestedAudiences } = await import("./suggested-audiences");

describe("SuggestedAudiences", () => {
  it("lists each suggestion with its kind and an Add button, and says Add creates nothing on a channel", () => {
    h.q.data = { sets: [{ id: "1", name: "Pepper buyers who have not reordered", kind: "customers", description: "180 customers" }, { id: "2", name: "Kochi, 25 to 40", kind: null }] };
    const html = renderToStaticMarkup(<SuggestedAudiences />);
    expect(html).toContain("Suggested by Peakhour");
    expect(html).toContain("Your customers");
    expect(html).toContain("Place, age or other");
    expect((html.match(/>Add</g) ?? []).length).toBe(2);
    expect(html).toContain("nothing is created on a channel until a campaign uses it");
  });
  it("shows nothing when there is nothing to suggest, and an error is not an empty list", () => {
    h.q.data = { sets: [] };
    expect(renderToStaticMarkup(<SuggestedAudiences />)).toBe("");
    h.q.isError = true;
    expect(renderToStaticMarkup(<SuggestedAudiences />)).toContain("audiences Peakhour suggests");
    h.q.isError = false;
  });
});
