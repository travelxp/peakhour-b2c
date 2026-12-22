import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * A3 CONNECTION CENSUS (b2c). "Is this connected?" has one answer (`lib/channel-connection.ts`: `providerConnection`, `channelConnection`, `metaRefusal`, `statusNeedsReconnect`). A file that
 * decides it with `.connected === true` or `status === "active" || status === "error"` is a second rule. The files below are the ones that may, each for a reason. A NEW file in this
 * list fails here: route it through channel-connection, or add it with the reason it must differ.
 */
const SRC = join(process.cwd(), "src");
const MAY: Record<string, string> = {
  "app/(site)/dashboard/ads/ads-channels.ts": "Growth's Meta ADS login: a separate login, judged by its own rules",
  "app/(site)/dashboard/content/channel-cta.ts": "the channel catalogue's CTA (the row exists); Create's links add the publish rule on top",
  "components/content/create/use-create-session.ts": "Create's blog channels (CPREV/DRAFTS own it); follow-up in RECHECK",
  "components/website/traffic-view.tsx": "GA4 page: working = data can be read; a stopped login is routed through statusNeedsReconnect",
  "components/presence/network-connect-card.tsx": "Presence keeps its own states; the stopped ones are shown (isConnectedStatus)",
  "components/website/search-view.tsx": "GSC page: working = data can be read; a stopped login is routed through statusNeedsReconnect",
  "hooks/use-name-ask.ts": "Presence question: reads a network's own /status",
  "components/whatsapp/message-editor.tsx": "WhatsApp has its own states",
  "components/whatsapp/whatsapp-overview.tsx": "WhatsApp has its own states",
  "lib/campaign-connections.ts": "Growth ads connections",
  "lib/channels-nav.ts": "defines channelHealth, the login's own state",
  "lib/home-overview.ts": "Home's account list; Pages/Instagram take metaRefusal",
  "lib/integrations-meta.ts": "defines the Meta card split",
  "lib/listing-target.ts": "Presence listing target",
  "lib/meta-compose.ts": "the composer's Meta targets",
  "lib/presence-panels.ts": "Presence keeps its states; its words come from PRESENCE_CONNECTION_STATE",
  "lib/studio-publish.ts": "Studio's use-in-a-post, reads providerConnection",
};
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : []; });

describe("connection rule census (A3)", () => {
  it("no new file decides connection status on its own", () => {
    const rule = /\.connected === true|status === "active" \|\| [\w.?]*status === "error"/;
    const offenders = walk(SRC).map((p) => ({ rel: relative(SRC, p).split(sep).join("/"), src: readFileSync(p, "utf8") })).filter((f) => rule.test(f.src) && !(f.rel in MAY)).map((f) => f.rel);
    expect(offenders).toEqual([]);
  }, 60_000);
});
