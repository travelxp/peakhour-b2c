import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CONNECT_META_HREF, CREATE_META_CAMPAIGN_HREF, MetaQuickStartView } from "./meta-quick-start";

describe("Meta quick start", () => {
  it("connected Meta: a direct Create a Meta campaign link, saying no Growth setup, Google or WhatsApp is needed", () => {
    const out = renderToStaticMarkup(<MetaQuickStartView state="connected" />);
    expect(out).toContain("Create a Meta campaign");
    expect(out).toContain(`href="${CREATE_META_CAMPAIGN_HREF.replace(/&/g, "&amp;")}"`);
    expect(out).toMatch(/Google Ads or WhatsApp/);
    expect(out).toContain("saved paused");
  });
  it("not connected: offers Connect Meta, never a create link", () => {
    const out = renderToStaticMarkup(<MetaQuickStartView state="not_connected" />);
    expect(out).toContain(`href="${CONNECT_META_HREF}"`);
    expect(out).not.toContain("new=1");
  });
});
