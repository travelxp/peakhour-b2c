import type { ComponentType } from "react";
import { Mail } from "lucide-react";
import {
  BeehiivIcon,
  FacebookIcon,
  GoogleIcon,
  InstagramIcon,
  LinkedinIcon,
  TwitterIcon,
  WhatsAppIcon,
  YoutubeIcon,
} from "@/components/brand/brand-icons";
import { BRAND_COLORS, type BrandName } from "@/components/brand/brand-colors";
import { LOCAL_BRAND_LOGOS } from "@/lib/brand-logos";

/**
 * The ONE list of apps the Console names (Blueprint CA-16/CA-17, MAP rule E5): a display name and the official logo for each.
 * Apps, not companies: Instagram, Facebook, Messenger, ... ("Meta" only where Meta acts). A logo is an official brand file or
 * the brand-icons artwork, never typed letters. `channel-catalogue.test.tsx` fails when an entry has no real logo asset.
 */

export type ChannelKey =
  | "instagram"
  | "facebook"
  | "messenger"
  | "threads"
  | "whatsapp"
  | "whatsapp_status"
  | "google_search"
  | "google_shopping"
  | "youtube"
  | "linkedin"
  | "x"
  | "tiktok"
  | "beehiiv"
  | "wordpress"
  | "email"
  | "google_business";

/** A logo is inline artwork (a component), a checked-in file under public/, or (email only, a generic glyph) a lucide icon. */
export type ChannelLogoSpec =
  | { kind: "component"; Icon: ComponentType<{ className?: string }>; brand?: BrandName }
  | { kind: "file"; src: string; /** A black-on-transparent mark: shown light on a dark background. */ invertOnDark?: boolean }
  | { kind: "glyph"; Icon: ComponentType<{ className?: string }> };

export interface ChannelEntry {
  key: ChannelKey;
  /** What a merchant reads: "Instagram", "Google Search". */
  name: string;
  logo: ChannelLogoSpec;
}

export const CHANNEL_CATALOGUE: readonly ChannelEntry[] = [
  { key: "instagram", name: "Instagram", logo: { kind: "component", Icon: InstagramIcon, brand: "instagram" } },
  { key: "facebook", name: "Facebook", logo: { kind: "component", Icon: FacebookIcon, brand: "facebook" } },
  { key: "messenger", name: "Messenger", logo: { kind: "file", src: "/brands/messenger.svg" } },
  { key: "threads", name: "Threads", logo: { kind: "file", src: LOCAL_BRAND_LOGOS.threads ?? "/brands/threads.svg", invertOnDark: true } },
  { key: "whatsapp", name: "WhatsApp", logo: { kind: "component", Icon: WhatsAppIcon, brand: "whatsapp" } },
  { key: "whatsapp_status", name: "WhatsApp Status", logo: { kind: "component", Icon: WhatsAppIcon, brand: "whatsapp" } },
  { key: "google_search", name: "Google Search", logo: { kind: "component", Icon: GoogleIcon, brand: "google" } },
  { key: "google_shopping", name: "Google Shopping", logo: { kind: "component", Icon: GoogleIcon, brand: "google" } },
  { key: "youtube", name: "YouTube", logo: { kind: "component", Icon: YoutubeIcon, brand: "youtube" } },
  { key: "linkedin", name: "LinkedIn", logo: { kind: "component", Icon: LinkedinIcon, brand: "linkedin" } },
  { key: "x", name: "X", logo: { kind: "component", Icon: TwitterIcon, brand: "x" } },
  { key: "tiktok", name: "TikTok", logo: { kind: "file", src: LOCAL_BRAND_LOGOS.tiktok ?? "/brands/tiktok.svg", invertOnDark: true } },
  { key: "beehiiv", name: "beehiiv", logo: { kind: "component", Icon: BeehiivIcon, brand: "beehiiv" } },
  { key: "wordpress", name: "WordPress", logo: { kind: "file", src: "/brands/wordpress.svg" } },
  { key: "email", name: "Email", logo: { kind: "glyph", Icon: Mail } },
  { key: "google_business", name: "Google Business Profile", logo: { kind: "component", Icon: GoogleIcon, brand: "googleBusinessProfile" } },
];

/** Provider/channel keys the api uses that are the same app under another name. */
const ALIASES: Record<string, ChannelKey> = {
  twitter: "x",
  google: "google_search",
  googlebusiness: "google_business",
  google_business_profile: "google_business",
  gbp: "google_business",
  whatsapp_business: "whatsapp",
  newsletter: "beehiiv",
  tiktok_ads: "tiktok",
  x_ads: "x",
  meta_ads: "facebook",
  meta_instagram: "instagram",
  meta_facebook: "facebook",
};

const BY_KEY = new Map<string, ChannelEntry>(CHANNEL_CATALOGUE.map((c) => [c.key, c]));

/** The catalogue entry for an api channel key (case-insensitive, aliases resolved), or undefined for an unknown app. */
export function channelEntry(key: string): ChannelEntry | undefined {
  const k = key.toLowerCase();
  return BY_KEY.get(ALIASES[k] ?? k);
}

/** Display name for a channel key; falls back to the key as given so an unknown app is still named. */
export function channelName(key: string): string {
  return channelEntry(key)?.name ?? key;
}

/** The brand colour for a catalogue entry's inline artwork (a hex from brand-colors.ts), if it has one. */
export function channelColor(entry: ChannelEntry): string | undefined {
  if (entry.logo.kind !== "component" || !entry.logo.brand) return undefined;
  const hex = BRAND_COLORS[entry.logo.brand];
  // a black mark (X) would vanish on the dark background: it follows the text colour instead
  return hex === BRAND_COLORS.x ? "var(--foreground)" : hex;
}
