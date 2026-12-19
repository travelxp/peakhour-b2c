import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/components/upgrade/feature-gate", () => ({ FeatureGate: ({ children }: { children: unknown }) => children }));
const { SetupSlot } = await import("../presence-overview");

describe("the setup slot", () => {
  it("needs_location says to choose a place and links to where", () => {
    const h = renderToStaticMarkup(<SetupSlot state="needs_location" href="/dashboard/integrations" />);
    expect(h).toContain("Choose your place");
    expect(h).toContain('href="/dashboard/integrations"');
  });
  it("not_connected leaves the slot to the setup screen", () => expect(renderToStaticMarkup(<SetupSlot state="not_connected" href="/x" />)).toBe(""));
});
