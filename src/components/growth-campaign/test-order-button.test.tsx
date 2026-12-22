import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ test: { mutate: () => {}, isPending: false, isError: false, data: undefined as unknown } }));
vi.mock("@/hooks/use-test-order", () => ({ useTestOrder: () => h.test }));
vi.mock("@/components/role-fence", () => ({ RoleFence: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const { TestOrderButton } = await import("./test-order-button");

describe("TestOrderButton", () => {
  it("★says it is free and that no real order is made, before it is pressed", () => {
    const html = renderToStaticMarkup(<TestOrderButton />);
    expect(html).toContain("Send a test order · free");
    expect(html).toContain("No real order is made and nothing is sent to your ads");
    expect(html).not.toContain("Test order result");
  });
  it("shows each step with its word, so a stopped step is not only a colour", () => {
    h.test.data = { test: true, createdAnything: false, ok: false, message: "A test order would be stopped at the steps marked below. Nothing was created, sent or charged.", steps: [{ key: "a", label: "Your site is sending events", ok: true, detail: "Events arrived." }, { key: "b", label: "Google Ads would be told about the order", ok: false, detail: "It has never accepted an order from your store." }, { key: "c", label: "Ad clicks are saved with an order", ok: false, unsure: true, detail: "Could not tell yet: your store has no recent orders to look at." }] };
    const html = renderToStaticMarkup(<TestOrderButton />);
    expect(html).toContain("Nothing was created, sent or charged.");
    expect(html).toContain("Ready");
    expect(html).toContain("Stopped");
    expect(html).toContain("Not yet known");
  });
  it("a failed run says so and invents no result", () => {
    h.test.data = undefined;
    h.test.isError = true;
    expect(renderToStaticMarkup(<TestOrderButton />)).toContain("could not be run just now");
  });
});
