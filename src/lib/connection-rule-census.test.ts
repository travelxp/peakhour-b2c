import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * A3 CONNECTION CENSUS (b2c). "Is this connected?" has one answer (`lib/channel-connection.ts`: `providerConnection`, `channelConnection`, `metaRefusal`, `statusNeedsReconnect`). A file that
 * decides it on its own is a second rule. The files below are the ones that may, each for a reason. A NEW file that does is an offender here: route it through channel-connection, or add it
 * with the reason it must differ.
 *
 * ★EXACTLY WHICH SPELLINGS THIS CATCHES (it is a text scan, not a type check; scripts/mutate-connection-census.mjs plants each one and expects a failure):
 *   1. `x.connected === true`, `connected === true` (a destructured field), `x.connected == true`, and the yoda forms `true === x.connected`.
 *   2. `x.connected !== false`, `connected !== false` / `!= false`, and `false !== x.connected` (connected-unless-false is the same second rule).
 *   3. `status === "active" || ... status === "error"`, in either order, with `==` or `===`, and with 'single', "double" or `backtick` quotes.
 *   4. `["active", "error"].includes(...)` and `["error", "active"].includes(...)`, in any of the three quotes.
 * NOT caught (say so rather than pretend): a truthiness test (`if (x.connected)`, `Boolean(x.connected)`, `!!x.connected`), a `Set`/`switch` over statuses, a `status` compared through a variable
 * (`const ACTIVE = "active"`), and a rule spelled over a variable that holds the status list. Those are reviewed by eye; the spellings above are the ones that were found copied between pages.
 */
const SRC = join(process.cwd(), "src");
const MAY: Record<string, string> = {
  "app/(site)/dashboard/ads/ads-channels.ts": "Growth's Meta ADS login: a separate login, judged by its own rules",
  "app/(site)/dashboard/content/channel-cta.ts": "the channel catalogue's CTA: whether the provider row exists, to choose Connect or Open on a channel card; whether a post can be sent is decided by channel-connection (Create, the channel pages, Connected accounts)",
  "components/content/create/use-create-session.ts": "Create's blog channels (CPREV/DRAFTS own it); follow-up in RECHECK",
  "components/website/traffic-view.tsx": "GA4 page: working = data can be read; a stopped login is routed through statusNeedsReconnect",
  "components/presence/network-connect-card.tsx": "Presence keeps its own states; the stopped ones are shown (isConnectedStatus)",
  "components/website/search-view.tsx": "GSC page: working = data can be read; a stopped login is routed through statusNeedsReconnect",
  "hooks/use-name-ask.ts": "Presence question: reads a network's own /status",
  "app/(site)/dashboard/content/beehiiv/_components/overview.tsx": "Beehiiv: a tri-state (unknown while Home's summary loads or fails, never 'not connected') over the summary's own channel health",
  "components/whatsapp/message-editor.tsx": "WhatsApp has its own states",
  "components/whatsapp/whatsapp-overview.tsx": "WhatsApp has its own states",
  "lib/campaign-connections.ts": "Growth ads connections",
  "lib/channels-nav.ts": "defines channelHealth, the login's own state",
  "lib/integrations-meta.ts": "defines the Meta card split",
  "lib/listing-target.ts": "Presence listing target",
  "lib/meta-compose.ts": "the composer's Meta targets",
  "lib/presence-panels.ts": "Presence keeps its states; the words it renders come from PRESENCE_CONNECTION_STATE (network-connect-card, presence-setup-steps)",
  "lib/studio-publish.ts": "Studio's use-in-a-post, reads providerConnection",
};
const Q = "['\"`]";
const RULES = new RegExp(
  [
    String.raw`\bconnected\s*===?\s*true\b`,
    String.raw`\btrue\s*===?\s*[\w.?]*\bconnected\b`,
    String.raw`\bconnected\s*!==?\s*false\b`,
    String.raw`\bfalse\s*!==?\s*[\w.?]*\bconnected\b`,
    `status\\s*===?\\s*${Q}active${Q}\\s*\\|\\|\\s*[\\w.?]*status\\s*===?\\s*${Q}error${Q}`,
    `status\\s*===?\\s*${Q}error${Q}\\s*\\|\\|\\s*[\\w.?]*status\\s*===?\\s*${Q}active${Q}`,
    `\\[\\s*${Q}active${Q}\\s*,\\s*${Q}error${Q}\\s*\\]\\s*\\.includes\\(`,
    `\\[\\s*${Q}error${Q}\\s*,\\s*${Q}active${Q}\\s*\\]\\s*\\.includes\\(`,
  ].join("|"),
);
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : []; });

describe("connection rule census (A3)", () => {
  it("no new file decides connection status on its own", () => {
    const offenders = walk(SRC).map((p) => ({ rel: relative(SRC, p).split(sep).join("/"), src: readFileSync(p, "utf8") })).filter((f) => RULES.test(f.src) && !(f.rel in MAY)).map((f) => f.rel);
    expect(offenders).toEqual([]);
  }, 60_000);
});

describe("the census pattern's spellings", () => {
  it.each([
    "if (r.connected === true) {}",
    "if (connected === true) {}",
    "if (r.connected == true) {}",
    "if (true === r.connected) {}",
    'const ok = status === "active" || row.status === "error";',
    'const ok = status === "error" || row.status === "active";',
    'const ok = ["active", "error"].includes(s);',
    'const ok = ["error","active"].includes(s);',
    "if (r.connected !== false) {}",
    "if (connected != false) {}",
    "if (false !== r.connected) {}",
    "const ok = status === 'active' || row.status === 'error';",
    "const ok = status === `error` || row.status === `active`;",
    "const ok = ['active', 'error'].includes(s);",
    "const ok = [`error`, `active`].includes(s);",
  ])("catches %s", (line) => expect(RULES.test(line)).toBe(true));
  it("does not flag the shared rule's own words", () => {
    expect(RULES.test('return providerConnection(list, "facebook_pages") === "connected";')).toBe(false);
  });
});
