import { channelHealth } from "@/lib/channels-nav";
import { flattenMetaIntegration } from "@/lib/integrations-meta";
import { RECOVERABLE_STATUSES } from "@/lib/integration-card-state";
import type { ContentHubIntegration } from "@/lib/nav-queries";

/**
 * ONE ANSWER TO "IS THIS CHANNEL CONNECTED?" for every page that asks about a channel's connection, and nowhere else: Create (and its Where card), Connected accounts (the row's
 * pill), the channel pages (Instagram, Facebook, LinkedIn, X, Threads, TikTok ...), the sidebar's Channels group, the Calendar's New post and the recurring-post form, and
 * Studio's "use in a post". A page that decides it for itself will, sooner or later, say something the others do not (the report that started this: Instagram and Facebook
 * "Not added" on Create while Connected accounts showed both connected). So the rule lives here.
 *
 * NOT here, on purpose: Growth's Meta ADS connection. Ads run on a separate Meta login with its own permissions, judged by `campaign-connections` and `ads-channels`; it is
 * not the login a post is sent through, so "Instagram is connected for posts" says nothing about it and the two are never merged.
 *
 * The answer is three things, each from a source the api already owns:
 *  1. the login's own state: `channelHealth` (the integrations list, Facebook Pages and Instagram expanded out of the one Meta login by `flattenMetaIntegration`,
 *     exactly as Connected accounts shows them): connected, broken (needs reconnecting) or none;
 *  2. for Facebook and Instagram, whether a post can really be SENT: `metaPublish`, which the api serves beside the list from the scheduler's own predicate. ANY refusal
 *     there ("canPublish: false") means the channel is not postable, and its reason picks the words (Choose a Page, Link Instagram to your Page ...), so a login that works
 *     but cannot post is never shown as "Connected";
 *  3. the words, one set, so no page invents its own ("Not added" was a word about a post, read as a word about a connection).
 *
 * Nothing here reads a Page id or a token. A page that wants to know "may I offer this channel?" asks `canPost`; one that wants to say why not reads `words`.
 */

export type ChannelKey = "linkedin" | "instagram" | "facebook" | "x" | "threads";
export const CHANNEL_KEYS: readonly ChannelKey[] = ["linkedin", "instagram", "facebook", "x", "threads"];

/** The integration provider each channel's connection lives under. */
export const CHANNEL_PROVIDER: Record<ChannelKey, string> = {
  linkedin: "linkedin_content",
  instagram: "instagram",
  facebook: "facebook_pages",
  x: "x",
  threads: "threads",
};

export type ConnectionState = "connected" | "needs_reconnect" | "needs_page" | "needs_instagram" | "needs_login_choice" | "needs_pages_login" | "not_connected";

/** The words for each state: the only ones a page may use for a channel's connection. */
export const CONNECTION_WORDS: Record<ConnectionState, string> = {
  connected: "Connected",
  needs_reconnect: "Needs reconnecting",
  needs_page: "Choose a Page",
  needs_instagram: "Link Instagram to your Page",
  needs_login_choice: "Choose which login posts",
  needs_pages_login: "Connect your Facebook Page",
  not_connected: "Not connected",
};

export interface ChannelConnection {
  channel: ChannelKey;
  state: ConnectionState;
  /** From CONNECTION_WORDS. */
  words: string;
  /** True only when a post can be sent to it now. */
  canPost: boolean;
}

/** What the api serves beside the list (peakhour-api `integrations/meta-publish-status.ts`). Absent from an older api: then the login's own state decides alone. */
export interface MetaPublishAnswer {
  facebook?: { canPublish: boolean; why?: string };
  instagram?: { canPublish: boolean; why?: string };
}

/** The list as the api sends it: the rows, and the Meta answer beside them. */
export interface IntegrationsList {
  integrations?: ContentHubIntegration[];
  metaPublish?: MetaPublishAnswer;
}

const make = (channel: ChannelKey, state: ConnectionState): ChannelConnection => ({ channel, state, words: CONNECTION_WORDS[state], canPost: state === "connected" });

/**
 * What a refusal from the api's `metaPublish` answer means in the words above, or null when the answer does not refuse (absent, or `canPublish: true`).
 * An older api sends no answer and the login's own state decides alone. An unknown reason still refuses: the api said no, so the channel is not postable, and "Needs reconnecting"
 * sends the merchant to the one place that can fix it.
 */
export function metaRefusal(answer: { canPublish: boolean; why?: string } | undefined): ConnectionState | null {
  if (!answer || answer.canPublish !== false) return null;
  switch (answer.why) {
    case "no_page_chosen":
      return "needs_page";
    case "no_instagram_linked":
      return "needs_instagram";
    case "several_logins":
      // more than one login could post and none is the Content one: the scheduler would refuse it as ambiguous
      return "needs_login_choice";
    case "no_pages_login":
      // the login works but has no Pages permission (a WhatsApp or ads login): setup, not a sign-in, the same as the api's Ask answer
      return "needs_pages_login";
    case "no_login":
      return "not_connected";
    case "needs_reconnect":
    default:
      // needs_reconnect (the login expired) and any reason this build does not know
      return "needs_reconnect";
  }
}

/** The statuses a login is stopped in and a merchant fixes by logging in again: ONE list, so a page reading a single provider's `/status` says "Needs reconnecting" like Connected accounts does. */
// Derived from the one list of recoverable statuses (integration-card-state), MINUS `error`: a provider's own `status` read can say `error` for a failed sync of a login that still works, so a page reading a
// single provider's `/status` treats only the two sign-in states as "Needs reconnecting" (an `error` row is shown by the list, which has the reason code).
export const RECONNECT_STATUSES: readonly string[] = RECOVERABLE_STATUSES.filter((s) => s !== "error");
export const statusNeedsReconnect = (status: string | undefined): boolean => status !== undefined && RECONNECT_STATUSES.includes(status);

/** One provider's connection state, from the integrations list (facebook_pages and instagram also read the api's `metaPublish` answer). Any provider, not only the five channels. */
export function providerConnection(list: IntegrationsList | undefined, provider: string): ConnectionState {
  const health = channelHealth(list?.integrations, provider);
  if (health === "broken") return "needs_reconnect";
  if (health === "none") return "not_connected";
  const key = provider === "facebook_pages" ? "facebook" : provider === "instagram" ? "instagram" : null;
  return (key ? metaRefusal(list?.metaPublish?.[key]) : null) ?? "connected";
}

/** One channel's connection, from the integrations list (undefined while it loads: then nothing is claimed, see `channelConnections`). */
export function channelConnection(list: IntegrationsList | undefined, channel: ChannelKey): ChannelConnection {
  return make(channel, providerConnection(list, CHANNEL_PROVIDER[channel]));
}

/**
 * The providers the sidebar lists under Channels: every one this business holds a connection for, working or not (a login that needs reconnecting or a Page chosen stays listed:
 * its page says what to fix). Same flatten and same states as everywhere else; only a provider that is "Not connected" is left out, and one the api offers only as `coming_soon`.
 */
export function listedProviders(list: IntegrationsList | undefined): Set<string> {
  const out = new Set<string>();
  for (const row of flattenMetaIntegration(Array.isArray(list?.integrations) ? list!.integrations! : [])) {
    if (row.availability === "coming_soon") continue;
    if (providerConnection(list, row.provider) !== "not_connected") out.add(row.provider);
  }
  return out;
}

/** Every channel's connection, or undefined while the list has not arrived: a page must not say "Not connected" about a list it has not read. */
export function channelConnections(list: IntegrationsList | undefined): Record<ChannelKey, ChannelConnection> | undefined {
  if (!list?.integrations) return undefined;
  return Object.fromEntries(CHANNEL_KEYS.map((c) => [c, channelConnection(list, c)])) as Record<ChannelKey, ChannelConnection>;
}

/** The channels a post can be sent to now, in `CHANNEL_KEYS` order. */
export function postableChannels(list: IntegrationsList | undefined): ChannelKey[] {
  const all = channelConnections(list);
  return all ? CHANNEL_KEYS.filter((c) => all[c].canPost) : [];
}
