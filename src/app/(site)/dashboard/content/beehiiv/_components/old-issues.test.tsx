// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import React, { act } from "react";
import { adRatingText, oldIssueCounts, OldIssuesCard } from "./old-issues";
import { AdScoreBar } from "./cards";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ContentStats } from "./shared";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stats = (over: Partial<ContentStats> = {}): ContentStats => ({
  total: 26, tagged: 22, taggedPercent: 85, highPotential: 6, rated: 20, evergreen: 9, avgAdScore: 6.4, evergreenPercent: 41, sectorDiversity: 5,
  shelfLifeDistribution: {}, sentimentDistribution: {}, ...over,
});

let host: HTMLDivElement | null = null;
function mount(node: React.ReactElement) {
  host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(<TooltipProvider>{node}</TooltipProvider>));
  return host;
}
afterEach(() => {
  host?.remove();
  host = null;
});

describe("Your old issues", () => {
  it("plain counts from /stats: read N of M, good to reuse, good for an ad, and the line that the rating is a guess", () => {
    expect(oldIssueCounts(stats())).toEqual({ total: 26, read: 22, reuse: 9, ad: 6 });
    const el = mount(<OldIssuesCard stats={stats()} loading={false} error={false} onRetry={() => {}} />);
    const text = el.textContent ?? "";
    expect(text).toContain("Your old issues");
    expect(text).toContain("26 in all");
    expect(text).toContain("Read by Peakhour22 of 26");
    expect(text).toContain("Good to reuse9");
    expect(text).toContain("Good for an ad, Peakhour's guess6");
    expect(text).toContain("The ad rating is Peakhour's guess");
    // the weighted score is gone from the page
    expect(text).not.toMatch(/out of 100|Ready to reuse|readiness/i);
  });

  it("an error is shown as an error with a way to retry, not as zero counts", () => {
    const retry = vi.fn();
    const el = mount(<OldIssuesCard stats={undefined} loading={false} error onRetry={retry} />);
    expect(el.textContent).toContain("Couldn't load your issues");
    expect(el.textContent).not.toContain("0 of");
    act(() => el.querySelector("button")!.click());
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("loading shows a busy placeholder, no numbers", () => {
    const el = mount(<OldIssuesCard stats={undefined} loading error={false} onRetry={() => {}} />);
    expect(el.querySelector("[aria-busy='true']")).not.toBeNull();
    expect(el.textContent).not.toMatch(/\d/);
  });
});

describe("the ad rating cell", () => {
  it("no score reads Not rated (not 0, not 5)", () => {
    const el = mount(<AdScoreBar score={undefined} />);
    expect(el.textContent).toBe("Not rated");
  });
  it("a score shows the number; the tooltip words say it is a guess", () => {
    const el = mount(<AdScoreBar score={8} why="A clear offer" />);
    expect(el.textContent).toBe("8");
    expect(adRatingText(8)).toBe("Peakhour's guess: 8 of 10");
  });
});
