import { Globe } from "lucide-react";
import { ChannelLogo } from "@/components/console/channel-logo";
import type { Channel } from "@/lib/inbox-view";

/** The customer's initials with the app's logo at the corner (the website chat gets a globe): the channel is a logo, not a word, in the list and the header. */
export function ChannelAvatar({ name, channel, className = "" }: { name: string; channel: Channel; className?: string }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  return (
    <span aria-hidden="true" className={`relative grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold ${className}`}>
      {initials}
      <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-card ring-2 ring-card">
        {channel === "storefront" ? <Globe className="size-3 text-info" /> : <ChannelLogo channel={channel} size={12} />}
      </span>
    </span>
  );
}
