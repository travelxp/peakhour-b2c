import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ role: "viewer" }));
vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role }] }),
  useOptionalAuth: () => ({ business: { _id: "b1" }, org: { _id: "o1" }, orgs: [{ _id: "o1", role: h.role }] }),
}));

const { GoogleCalloutsSection } = await import("./google-callouts-section");

const draw = () =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <GoogleCalloutsSection account={{ id: "123" } as never} />
    </QueryClientProvider>,
  );

describe("Google callouts as a viewer (FX-ROLES)", () => {
  it("the add form is inside a disabled fieldset with the one-line reason", () => {
    h.role = "viewer";
    const html = draw();
    expect(html).toMatch(/<fieldset[^>]*\sdisabled/);
    expect(html).toContain("Viewers can&#x27;t change callouts.");
  });
  it("an editor's form is live", () => {
    h.role = "editor";
    const html = draw();
    expect(html).not.toMatch(/<fieldset[^>]*\sdisabled/);
    expect(html).not.toContain("Viewers can");
  });
});
