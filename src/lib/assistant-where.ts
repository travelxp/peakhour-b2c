/**
 * "Where it's on" (Commerce › Shopper assistant, CM-ASSIST): the decisions, with no DOM so each can be asserted. The api's ONE assistant status
 * (`GET /v1/commerce/assistant/where`, the same service the Shopify app's Channels page reads) is the only verdict; nothing here reads the embed or
 * the live flag on its own to say whether shoppers get answers.
 *
 * ★A STATE NOT KNOWN IS "NOT CHECKED", NEVER A VERDICT. ★"ON STORE" IS NEVER SAID IN SUCCESS TONE WHILE SHOPPERS CANNOT BE ANSWERED: the api's `blocked` names why.
 * ★ADD TO ONLINE STORE WAITS FOR THE THEME STEP AND SAYS WHY, so a press the api would refuse is never offered.
 */
import { canPauseAssistant } from "@/lib/inbox-desk";

import { formatInBusinessZone } from "@/lib/zoned-format";
export type AssistantKind = "off" | "in_theme" | "testing" | "on_store" | "paused";
export type AssistantEmbed = "on" | "off" | "unknown";
export type BadgeTone = "success" | "warning" | "neutral";
export interface Badge {
  text: string;
  tone: BadgeTone;
}

/** The api's `AssistantStatus`, the parts this card reads. */
export interface AssistantStatusWire {
  status: AssistantKind | null;
  embed: AssistantEmbed;
  live: boolean;
  liveAt: string | null;
  tested: boolean;
  paused: { at: string | null; by: string | null } | null;
  whatsappConnected: boolean | null;
  whatsappOrderOnly: boolean | null;
  blocked: { store: string | null; whatsapp: string | null };
  blockUnread: { store: boolean; whatsapp: boolean };
}

/** `GET /v1/commerce/assistant/where`. */
export interface AssistantWhere {
  platform: string;
  /** False for a store with no theme to read (not on Shopify): the chat's own rows are not drawn. */
  storeChat: boolean;
  assistantStatus: AssistantStatusWire | null;
  assistantActivateUrl?: string | null;
  themeEditorUrl?: string | null;
  themeEditorAddBlockUrl?: string | null;
  assistantMembersOnly?: boolean;
  /** An Instagram account is connected for this business; null when the api could not read it. The Instagram row is drawn only on true. */
  instagramConnected?: boolean | null;
  /** WhatsApp's number (last four digits only) and when Peakhour last checked its health; null when there is no number to name. */
  whatsappNumber?: { maskedNumber: string | null; checkedAt: string | null } | null;
}

/**
 * The line under WhatsApp: "Answers from ••••3210 · health checked 21 Dec, 4:20 pm". Only what the api sent: a number it did not name and a check it
 * never made are left out, never guessed; null when there is nothing to say.
 */
export function whatsappNumberLine(n: AssistantWhere["whatsappNumber"], locale = "en-IN"): string | null {
  if (!n) return null;
  const parts: string[] = [];
  if (n.maskedNumber) parts.push(`Answers from ${n.maskedNumber}`);
  if (n.checkedAt) {
    const d = new Date(n.checkedAt);
    if (!Number.isNaN(d.getTime())) parts.push(`health checked ${formatInBusinessZone(d, locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`);
  }
  return parts.length ? parts.join(" · ") : null;
}

export const BLOCK_BADGE: Record<string, Badge> = {
  paused: { text: "Paused", tone: "warning" },
  no_plan: { text: "Not answering", tone: "warning" },
  out_of_credits: { text: "Out of Peaks", tone: "warning" },
  monthly_limit: { text: "Limit reached", tone: "warning" },
  password: { text: "Store password", tone: "warning" },
  order_only: { text: "Order messages only", tone: "neutral" },
};
const OTHER_BLOCK: Badge = { text: "Not answering", tone: "warning" };

export const BLOCK_LINE: Record<string, string> = {
  paused: "It is paused on every channel, so it answers no one until you resume it.",
  no_plan: "It isn't answering: your plan isn't active. Shopper messages go to your team.",
  out_of_credits: "It isn't answering: you've used this month's Peaks. Shopper messages go to your team.",
  monthly_limit: "It isn't answering: shopper chats reached your monthly limit. Shopper messages go to your team.",
  password: "Your store has a password, so shoppers can't reach the assistant.",
  order_only: "Order messages only. The assistant does not reply to anything else on WhatsApp.",
};
const OTHER_LINE = "It isn't answering shoppers right now.";

const blockBadge = (b: string): Badge => BLOCK_BADGE[b] ?? OTHER_BLOCK;
export const blockLine = (b: string): string => BLOCK_LINE[b] ?? OTHER_LINE;

/** The store chat's badge: "On store", "Testing", "In your theme", "Off in your theme", "Paused" and the api's reasons; null status is "Not checked". */
export function storeChatBadge(s: AssistantStatusWire | null): Badge {
  // a pause comes first, as in the api and in `storeChatLine`: it answers no one on any channel
  if (s?.status === "paused") return { text: "Paused", tone: "warning" };
  if (s?.status && s.blocked.store) return blockBadge(s.blocked.store);
  switch (s?.status) {
    case "on_store":
      return { text: "On store", tone: s.blockUnread.store ? "neutral" : "success" };
    case "testing":
      return { text: "Testing", tone: "warning" };
    case "in_theme":
      return { text: "In your theme", tone: "warning" };
    case "off":
      return { text: "Off in your theme", tone: "warning" };
    default:
      return { text: "Not checked", tone: "neutral" };
  }
}

/** WhatsApp's own state, from the same status: not connected, replying, or the reason it is not. */
export function whatsappBadge(s: AssistantStatusWire | null): Badge {
  if (!s) return { text: "Not checked", tone: "neutral" };
  if (s.whatsappConnected === null) return { text: "Not checked", tone: "neutral" };
  if (!s.whatsappConnected) return { text: "Not connected", tone: "neutral" };
  if (s.status === "paused") return BLOCK_BADGE.paused!;
  if (s.blocked.whatsapp) return blockBadge(s.blocked.whatsapp);
  // no verdict means the pause or the switch was not read: "Replying" is then not claimed
  return s.status === null || s.blockUnread.whatsapp ? { text: "Not checked", tone: "neutral" } : { text: "Replying", tone: "success" };
}

/** The one-line state under the store chat's name. */
export function storeChatLine(s: AssistantStatusWire | null, dayText: (iso: string | null) => string): string {
  if (!s || s.status === null) return "We couldn't read your theme just now, so we can't say whether the chat is on.";
  if (s.status === "paused") return BLOCK_LINE.paused!;
  if (s.blocked.store) return blockLine(s.blocked.store);
  if (s.embed === "off") return "Switch the chat on in your theme (App embeds) before you test it or add it to your online store.";
  if (s.live) {
    const since = dayText(s.liveAt);
    return s.blockUnread.store ? "We couldn't check whether shoppers get answers just now." : `${since ? `Since ${since}. ` : ""}Shoppers can ask it on every page.`;
  }
  return s.tested ? "You tested it. Shoppers can't see it until you add it to your online store." : "On in your theme. Ask it a question on your store, then add it to your online store.";
}

export const WAITS_FOR_THEME = "Switch the chat on in your theme first.";

/**
 * Why "Added to your online store" cannot be switched ON now, or null when it can (the api's `goLiveBlockedReason`: only an embed known to be off blocks).
 * Taking it off is never blocked. An unread theme leaves the press possible: the api reads the theme itself and says so.
 */
export function addBlockedWhy(s: AssistantStatusWire | null): string | null {
  return s?.embed === "off" ? WAITS_FOR_THEME : null;
}

/** Only an owner or admin changes how shoppers are served; everyone else reads the state. */
export const canChangeWhere = canPauseAssistant;

/** An error from a switch press in the merchant's words (the api's own message when it sent one). */
export function pressError(e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  return m && m.length < 200 ? m : "We couldn't change that just now. Nothing was changed.";
}
