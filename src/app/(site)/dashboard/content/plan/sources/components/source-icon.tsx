import { FileText, Globe, Headphones, Mail, Rss } from "lucide-react";
import { InstagramIcon, TwitterIcon, YoutubeIcon } from "@/components/brand/brand-icons";
import type { SourceType } from "../types";

/** The small mark in front of a source: the app's own logo for Instagram, X and YouTube, a plain icon for the rest. Decorative: the name beside it says what it is. */
export function SourceIcon({ type }: { type: SourceType }) {
  const cls = "size-4";
  const Icon =
    type === "instagram_handle" ? InstagramIcon : type === "x_handle" ? TwitterIcon : type === "youtube_channel" ? YoutubeIcon : type === "rss" ? Rss : type === "newsletter" ? Mail : type === "podcast" ? Headphones : type === "uploaded_doc" ? FileText : Globe;
  return (
    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/40 text-muted-foreground">
      <Icon className={cls} />
    </span>
  );
}

/** What a source is, in the words the add box uses ("News feed · every day"). */
export function kindWords(type: SourceType): string {
  switch (type) {
    case "rss": return "News feed";
    case "website": return "Website";
    case "newsletter": return "Newsletter";
    case "podcast": return "Podcast";
    case "x_handle": return "X";
    case "instagram_handle": return "Instagram";
    case "youtube_channel": return "YouTube";
    case "uploaded_doc": return "File";
  }
}
