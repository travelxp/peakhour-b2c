/* eslint-disable @next/next/no-img-element -- brand files are small static svgs under public/brands */
import { channelColor, channelEntry } from "@/lib/channel-catalogue";
import { cn } from "@/lib/utils";

/**
 * The official logo of an app from the channel catalogue, with its name beside it when `showName`.
 * Never typed letters: an unknown key renders its name as text only. The logo is decorative (`aria-hidden`) because the name carries the meaning;
 * with `showName={false}` the name goes in an `sr-only` span.
 * Example: `<ChannelLogo channel="instagram" showName />`
 */
export function ChannelLogo({ channel, showName = false, size = 16, className, label }: { channel: string; showName?: boolean; size?: number; className?: string; /** The name to show instead of the catalogue's (the api's own name for the channel, so the visible name matches the control's accessible name). */ label?: string }) {
  const entry = channelEntry(channel);
  if (!entry) return <span className={cn("text-sm", className)}>{label ?? channel}</span>;
  const { logo } = entry;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} data-slot="channel-logo" data-channel={entry.key}>
      {logo.kind === "file" ? (
        <img src={logo.src} alt="" aria-hidden width={size} height={size} className={cn("shrink-0", logo.invertOnDark && "dark:invert")} />
      ) : (
        <span className="inline-flex shrink-0" style={{ width: size, height: size, color: logo.kind === "component" ? channelColor(entry) : undefined }}>
          <logo.Icon className="size-full" />
        </span>
      )}
      <span className={showName ? "text-sm" : "sr-only"}>{label ?? entry.name}</span>
    </span>
  );
}

/** A stacked pair of logos (the prototype's `.lgs`): Instagram + Facebook for one post. Example: `<ChannelLogoStack channels={["instagram","facebook"]} />` */
export function ChannelLogoStack({ channels, size = 16 }: { channels: string[]; size?: number }) {
  return (
    <span className="inline-flex items-center -space-x-1">
      {channels.map((c) => (
        <span key={c} className="rounded-full bg-card p-0.5 ring-1 ring-border">
          <ChannelLogo channel={c} size={size} />
        </span>
      ))}
    </span>
  );
}
