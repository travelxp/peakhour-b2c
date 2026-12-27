import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("./lead-forms-panel", () => ({ LeadFormsPanel: () => "LEAD-FORMS-PANEL" }));

const { LeadFormCard } = await import("./lead-form-card");

function render(rows: unknown[] | undefined) {
  const qc = new QueryClient();
  if (rows) qc.setQueryData(["content-hub-integrations"], { integrations: rows });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <LeadFormCard />
    </QueryClientProvider>,
  );
}

describe("LeadFormCard", () => {
  it("★LinkedIn connected: offers Edit form (a button, not a link into the old panel)", () => {
    const out = render([{ provider: "linkedin_ads", connected: true, status: "active" }]);
    expect(out).toContain("Edit form");
    expect(out).not.toContain("Edit forms");
    expect(out).not.toContain("manage-campaigns");
    expect(out).not.toContain("?channel=");
  });
  it("LinkedIn not connected: says where to connect it", () => {
    const out = render([]);
    expect(out).toContain('href="/dashboard/integrations"');
    expect(out).toContain("Connect LinkedIn Ads");
    expect(out).not.toContain("Edit form");
  });
  it("while connections load, Edit form waits (disabled)", () => {
    expect(render(undefined)).toMatch(/<button[^>]*disabled[^>]*>Edit form/);
  });
});
