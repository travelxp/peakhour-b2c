import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/link", () => ({ default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));

const { BackToPlan } = await import("./creative-workspace");
const PLAN = "a1b2c3d4e5f60718293a4b5c";

describe("the creative page's way back to its plan (brief.planId)", () => {
  it("links the plan editor when the brief was made for a plan", () => {
    expect(renderToStaticMarkup(<BackToPlan planId={PLAN} />)).toContain(`href="/dashboard/growth/campaigns/new/plan?draft=${PLAN}"`);
  });
  it("shows nothing for no plan, or an id that is not an id", () => {
    expect(renderToStaticMarkup(<BackToPlan planId={undefined} />)).toBe("");
    expect(renderToStaticMarkup(<BackToPlan planId="p1" />)).toBe("");
  });
});
