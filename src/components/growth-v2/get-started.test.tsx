import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GetStartedView, ManualCampaignCard } from "./get-started";
import type { PendingPlan } from "@/lib/growth-v2-pending";

const pending: PendingPlan = { sentAt: 1, body: { goals: [], currency: "INR", monthlyCeiling: 1 } };
const metaLink = { key: "meta" as const, label: "Meta", state: "connected" as const, href: "/dashboard/growth/campaigns?channel=meta&new=1", note: "" };

describe("Growth home before setup (GM-2)", () => {
  it("offers both ways, side by side, in the owner's words", () => {
    const out = renderToStaticMarkup(<GetStartedView links={[metaLink]} newCampaign={<button>New campaign</button>} />);
    expect(out).toContain("New campaign");
    expect(out).toContain("Let Peakhour run your ads");
    expect(out).toContain("It ends with Start plan");
    expect(out).not.toContain("one confirmation on WhatsApp");
    expect(out).toContain("Nothing spends until it is pressed");
    expect(out).toContain("Create a campaign yourself");
    expect(out).toContain("No Growth setup and no WhatsApp");
    expect(out).toContain("saved paused");
    expect(out).toContain('href="/dashboard/growth/start"');
    expect(out).toContain('href="/dashboard/growth/campaigns?channel=meta&amp;new=1"');
    expect(out).not.toContain("Waiting for your confirmation");
  });

  it("a button per connected channel, or Connect an ad account when there is none", () => {
    const two = renderToStaticMarkup(<ManualCampaignCard links={[metaLink, { key: "x" as const, label: "X", state: "connected" as const, href: "/dashboard/growth/campaigns?channel=x&new=1", note: "" }]} />);
    expect(two).toContain("New Meta campaign");
    expect(two).toContain("New X campaign");
    expect(two).not.toContain("Connect an ad account");
    const none = renderToStaticMarkup(<ManualCampaignCard links={[{ ...metaLink, state: "connect" as const, href: "/dashboard/integrations" }]} />);
    expect(none).toContain("Connect an ad account");
    expect(none).toContain('href="/dashboard/integrations"');
  });

  it("claims nothing while the connections load", () => {
    const out = renderToStaticMarkup(<ManualCampaignCard links={undefined} />);
    expect(out).not.toContain("Connect an ad account");
    expect(out).not.toContain("New Meta campaign");
  });

  it("with a plan waiting: says so, offers Resend and Change answers, keeps the manual card under it", () => {
    const out = renderToStaticMarkup(<GetStartedView pending={pending} links={[metaLink]} />);
    expect(out).toContain("Waiting for your confirmation on WhatsApp");
    expect(out).toContain("Send the link again");
    expect(out).toContain("Change my answers");
    expect(out).not.toContain("Let Peakhour run your ads");
    expect(out.indexOf("Waiting for your confirmation")).toBeLessThan(out.indexOf("Create a campaign yourself"));
  });

  it("shows a failed resend as an alert", () => {
    const out = renderToStaticMarkup(<GetStartedView pending={pending} links={[]} resendError="We could not send the plan." />);
    expect(out).toContain('role="alert"');
    expect(out).toContain("We could not send the plan.");
  });
});

describe("a connection with no New campaign entry (LinkedIn, or a stale one)", () => {
  it("opens Ad campaigns instead of telling them to connect an account they have", () => {
    const out = renderToStaticMarkup(<ManualCampaignCard links={[]} hasConnection />);
    expect(out).toContain("Open Ad campaigns");
    expect(out).toContain('href="/dashboard/growth/campaigns"');
    expect(out).not.toContain("Connect an ad account");
  });
});
