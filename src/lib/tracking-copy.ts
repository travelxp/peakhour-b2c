import type { ClickCaptureState, TagStatus } from "@/lib/api/growth";

/** The channel's name as a merchant knows it: the apps, not the company that owns two of them. */
const CHANNEL: Record<string, string> = { meta: "Instagram and Facebook", google_ads: "Google Ads", linkedin: "LinkedIn", tiktok: "TikTok", x: "X" };
export const trackingChannelLabel = (key: string): string => CHANNEL[key] ?? key;

/** Why an order was not credited to a campaign, in a sentence (the api's verdict reasons). */
const REASON: Record<string, string> = {
  no_click_id: "The order came with no ad click saved",
  conflicting_click_ids: "The order carried clicks from more than one ad that disagree",
  no_paid_campaign: "The click was not from a campaign Peakhour runs",
  click_after_order: "The ad click was recorded after the order",
};
export const attributionReasonLabel = (reason: string): string => REASON[reason] ?? "Another reason";

/** A channel tag's state in words (the colour is never the only signal). */
export function tagWord(status: TagStatus): { tone: "ok" | "high" | "med"; word: string } {
  switch (status) {
    case "working": return { tone: "ok", word: "Working" };
    case "not_seen_recently": return { tone: "high", word: "Not seen recently" };
    case "never_seen": return { tone: "med", word: "Never seen" };
    case "not_connected": return { tone: "med", word: "Not connected" };
    case "cannot_measure": return { tone: "med", word: "Cannot be checked" };
  }
}

/** What the Shopify click-capture verdict says, and what to do. Never claims "off" on a handful of orders. */
export function clickCaptureLine(state: ClickCaptureState, c: { ordersChecked: number; ordersWithClickId: number; windowDays: number }): { tone: "ok" | "high" | "med"; text: string } | null {
  switch (state) {
    case "not_applicable": return null;
    case "no_orders": return { tone: "med", text: `No orders in the last ${c.windowDays} days, so there is nothing to check yet.` };
    case "too_early": return { tone: "med", text: `Too early to tell: ${c.ordersChecked} order${c.ordersChecked === 1 ? "" : "s"} in the last ${c.windowDays} days, or no ads running.` };
    case "capturing": return { tone: "ok", text: `Your store is saving ad clicks: ${c.ordersWithClickId} of ${c.ordersChecked} orders in the last ${c.windowDays} days carried one.` };
    case "none_seen": return { tone: "high", text: `None of ${c.ordersChecked} orders in the last ${c.windowDays} days carried an ad click while ads were running. Check that the Peakhour app is switched on in your store theme.` };
  }
}
