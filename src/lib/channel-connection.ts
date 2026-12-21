import { channelHealth } from "@/lib/channels-nav";
import type { ContentHubIntegration } from "@/lib/nav-queries";

/**
 * ONE ANSWER TO "IS THIS CHANNEL CONNECTED?" for every page that asks: Create, Connected accounts, the channel pages, Home, the Calendar's New post, the Repurpose
 * picker, Studio's "use in a post" and Growth. A page that decides it for itself will, sooner or later, say something the others do not (the report that started this:
 * Instagram and Facebook "Not added" on Create while Connected accounts showed both connected). So the rule lives here and nowhere else.
 *
 * The answer is three things, each from a source the api already owns:
 *  1. the login's own state: `channelHealth` (the integrations list, Facebook Pages and Instagram expanded out of the one Meta login by `flattenMetaIntegration`,
 *     exactly as Connected accounts shows them): connected, broken (needs reconnecting) or none;
 *  2. for Facebook and Instagram, whether a post can really be SENT: `metaPublish`, which the api serves beside the list from the scheduler's own predicate. A login
 *     that lists several Pages with none chosen is connected on Connected accounts and still cannot post: that is "Choose a Page", not "Connected";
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

export type ConnectionState = "connected" | "needs_reconnect" | "needs_page" | "not_connected";

/** The words for each state: the only ones a page may use for a channel's connection. */
export const CONNECTION_WORDS: Record<ConnectionState, string> = {
  connected: "Connected",
  needs_reconnect: "Needs reconnecting",
  needs_page: "Choose a Page",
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

/** One channel's connection, from the integrations list (undefined while it loads: then nothing is claimed, see `channelConnections`). */
export function channelConnection(list: IntegrationsList | undefined, channel: ChannelKey): ChannelConnection {
  const rows = list?.integrations;
  const health = channelHealth(rows, CHANNEL_PROVIDER[channel]);
  if (health === "broken") return make(channel, "needs_reconnect");
  if (health === "none") return make(channel, "not_connected");
  // The login works. For the two Pages-backed channels the api says whether a post can actually be sent (the scheduler's own predicate): a login that lists several
  // Pages with none chosen is "Choose a Page", the same words Connected accounts' row shows for it. An older api that sends no answer leaves the login's state to decide.
  if (channel === "facebook" || channel === "instagram") {
    const answer = list?.metaPublish?.[channel];
    if (answer && !answer.canPublish && answer.why === "no_page_chosen") return make(channel, "needs_page");
  }
  return make(channel, "connected");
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
