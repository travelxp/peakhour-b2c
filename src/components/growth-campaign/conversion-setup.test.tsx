import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ business: { _id: "biz-1" } }) }));
vi.mock("./meta-dataset-card", () => ({ MetaDatasetCard: ({ accounts }: { accounts: { id: string }[] }) => `META-DATASET:${accounts.map((a) => a.id).join(",")}` }));
vi.mock("./google-conversion-section", () => ({ GoogleConversionTrackingSection: ({ account }: { account: { id: string } }) => `GOOGLE-CONVERSION:${account.id}` }));
vi.mock("./google-website-conversion-section", () => ({ GoogleWebsiteConversionSection: ({ account }: { account: { id: string } }) => `GOOGLE-WEBSITE:${account.id}` }));

const { ConversionSetup } = await import("./conversion-setup");

const FACEBOOK = { provider: "facebook", connected: true, status: "active", account: { extra: { adAccounts: [{ id: "act_1", name: "Main" }], capabilities: {} } } };
const GOOGLE = { provider: "google_ads", connected: true, status: "active" };

function render(seed: (qc: QueryClient) => void) {
  const qc = new QueryClient();
  seed(qc);
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <ConversionSetup />
    </QueryClientProvider>,
  );
}

describe("ConversionSetup (Growth › Tracking)", () => {
  it("★nothing connected: each channel says to connect it in Connected accounts", () => {
    const out = render((qc) => qc.setQueryData(["content-hub-integrations"], { integrations: [] }));
    expect(out).toContain("Instagram and Facebook conversions are set up once");
    expect(out).toContain("Google conversions are set up once");
    expect(out).toContain('href="/dashboard/integrations"');
    expect(out).not.toContain("META-DATASET");
  });

  it("★Meta connected with an enabled ad account: the dataset card is offered for it", () => {
    const out = render((qc) => {
      qc.setQueryData(["content-hub-integrations"], { integrations: [FACEBOOK] });
      qc.setQueryData(["meta-ads-accounts", "biz-1"], { accounts: [{ id: "act_1", name: "Main" }, { id: "act_2", name: "Other" }], enabledAccounts: [{ id: "act_1" }], enabledIds: ["act_1"], defaultId: "act_1" });
    });
    expect(out).toContain("META-DATASET:act_1");
    expect(out).not.toContain("META-DATASET:act_1,act_2");
  });

  it("Meta connected but no ad account enabled: points to Connected accounts, offers no dataset", () => {
    const out = render((qc) => {
      qc.setQueryData(["content-hub-integrations"], { integrations: [FACEBOOK] });
      qc.setQueryData(["meta-ads-accounts", "biz-1"], { accounts: [{ id: "act_1", name: "Main" }], enabledAccounts: [], enabledIds: [], defaultId: null });
    });
    expect(out).toContain("to choose where Instagram and Facebook purchases are sent");
    expect(out).not.toContain("META-DATASET");
  });

  it("★Google connected: the conversion action and website tag are offered for the enabled account only", () => {
    const out = render((qc) => {
      qc.setQueryData(["content-hub-integrations"], { integrations: [GOOGLE] });
      qc.setQueryData(["google-ads-accounts", "biz-1"], { adAccounts: [{ id: "1234567890", name: "Shop" }, { id: "999", name: "Not ours" }], enabledIds: ["1234567890"], defaultId: "1234567890" });
    });
    expect(out).toContain("GOOGLE-CONVERSION:1234567890");
    expect(out).toContain("GOOGLE-WEBSITE:1234567890");
    expect(out).not.toContain("999");
  });
});
