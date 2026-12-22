"use client";

import { Fragment, useState } from "react";
import { MediaImage } from "@/components/shared/media-image";
import { ChannelLogo } from "@/components/console/channel-logo";
import { channelEntry } from "@/lib/channel-catalogue";
import { cn } from "@/lib/utils";
import { styleFor, type PreviewStyle } from "./styles";

export interface PreviewMedia {
  url: string;
  kind: "image" | "video";
  alt: string | null;
  durationSec?: number;
}

export interface ChannelPreviewProps {
  /** Channel key from the registry. An app with no style entry is drawn as a plain card. */
  channel: string;
  /** The account's name as that app shows it (the business's name). */
  accountName: string;
  /** The account's handle, when the app shows one. */
  handle?: string | null;
  /** The planned time, already formatted in the business's zone ("Thu 3 Dec, 6:00 pm"). */
  whenLabel?: string;
  text: string;
  hook?: string | null;
  hashtags?: readonly string[];
  firstComment?: string | null;
  link?: { url: string; domain: string; title: string | null } | null;
  media: readonly PreviewMedia[];
  /** The post as parts already (an X thread the merchant wrote part by part): shown as is, numbered, never re-cut. */
  parts?: readonly string[];
  /** Fold long words behind "…see more" where the app does (Create's preview). Off by default: an approver must see every word and tag that goes out. */
  fold?: boolean;
  className?: string;
}

const TAG = /(#[\p{L}\p{M}\p{N}_]+)/u;

/** Text with its hashtags marked (a link colour when the app draws them as links) and line breaks kept. */
function Words({ text, tagLinks }: { text: string; tagLinks: boolean }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(TAG).map((part, j) => (part.startsWith("#") && tagLinks ? <span key={j} className="text-state-info-on-tint">{part}</span> : <Fragment key={j}>{part}</Fragment>))}
        </Fragment>
      ))}
    </>
  );
}

/** Cut text into parts of at most `max` characters at a space or line break, so a thread reads as parts. */
export function splitThread(text: string, max: number): string[] {
  const t = text.trim();
  if (t.length <= max) return [t];
  const out: string[] = [];
  let rest = t;
  while (rest.length > max) {
    const slice = rest.slice(0, max);
    const at = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
    const cut = at > max * 0.5 ? at : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** The words up to `max` characters, cut at a space, as an app folds a long post behind "…see more". The whole text when it fits. */
export function foldAt(text: string, max: number, maxLines: number | null = null): { shown: string; cut: boolean } {
  // the app's line limit and its length limit: whichever comes first wins
  const lines = text.split("\n");
  const byLines = maxLines !== null && lines.length > maxLines;
  const head = byLines ? lines.slice(0, maxLines).join("\n").trimEnd() : text;
  if (head.length <= max) return { shown: head, cut: byLines };
  const slice = head.slice(0, max);
  const at = Math.max(slice.lastIndexOf(" "), slice.lastIndexOf("\n"));
  return { shown: (at > max * 0.6 ? slice.slice(0, at) : slice).trimEnd(), cut: true };
}

const mmss = (s: number) => {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

function subLine(s: PreviewStyle, p: Pick<ChannelPreviewProps, "handle" | "whenLabel">, reel: boolean): string {
  const when = p.whenLabel ?? "";
  switch (s.sub) {
    case "place": return reel ? "Reel" : "";
    case "when-public": return [when, "Public"].filter(Boolean).join(" · ");
    case "followers-when": return when;
    case "handle-when": return [p.handle ? `@${p.handle.replace(/^@/, "")}` : "", when].filter(Boolean).join(" · ");
    default: return "";
  }
}

const ASPECT = { square: "aspect-square", portrait: "aspect-[4/5]", wide: "aspect-video" } as const;

/**
 * One post drawn the way its app shows it, from a style descriptor (`styles.ts`). No branch here names an app: a header line, where the
 * text sits against the picture, hashtag colour, link card, carousel dots, a Reel badge and a thread split are all switches in the descriptor.
 * An unknown channel gets the plain card. Pictures and videos are the real files, lazy, in a box whose shape is fixed before they load.
 */
export function ChannelPreview(p: ChannelPreviewProps) {
  const entry = channelEntry(p.channel);
  const style = styleFor(entry?.key ?? p.channel);
  const name = entry?.name ?? p.channel;
  const first = p.media[0];
  const reel = style.reelAspect && first?.kind === "video";
  const aspect = ASPECT[reel ? "portrait" : style.aspect];
  const body = [p.hook && !p.text.startsWith(p.hook) ? p.hook : "", p.text].filter(Boolean).join("\n\n");
  // the words that were opened: a different post is folded again
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const whole = p.parts && p.parts.length > 0 ? [...p.parts] : style.splitAt ? splitThread(body, style.splitAt) : [body];
  // an app that folds long words shows the first part cut with "…see more"; the merchant can open it, as on the app
  const fold = p.fold && style.seeMoreAt && openedFor !== whole[0] ? foldAt(whole[0]!, style.seeMoreAt, style.seeMoreLines) : { shown: whole[0]!, cut: false };
  const parts = fold.cut ? [fold.shown] : whole;
  // a tag is already in the words only when the same whole tag is (case aside): #Christmas is not covered by #ChristmasHamper
  const inText = new Set((p.text.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? []).map((t) => t.toLowerCase()));
  const tags = (p.hashtags ?? []).filter((h) => !inText.has((h.startsWith("#") ? h : `#${h}`).toLowerCase()));
  const sub = subLine(style, p, reel);

  const picture = first ? (
    <div className={cn("relative w-full overflow-hidden bg-muted", aspect)}>
      {first.kind === "video" ? (
        <video src={first.url} controls preload="metadata" playsInline muted aria-label={first.alt ?? `Video for ${name}`} className="size-full object-cover" />
      ) : (
        <MediaImage src={first.url} alt={first.alt ?? `Photo 1 of ${p.media.length} for ${name}`} width={640} height={640} className="size-full object-cover" />
      )}
      {first.kind === "video" && style.videoBadge ? (
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-px text-micro font-medium text-white">▶ {style.videoBadge}{first.durationSec ? ` ${mmss(first.durationSec)}` : ""}</span>
      ) : p.media.length > 1 && style.carousel ? (
        <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-px text-micro font-medium text-white" aria-hidden>1/{p.media.length}</span>
      ) : null}
    </div>
  ) : null;

  const dots = style.carousel && !reel && p.media.length > 1 ? (
    <div aria-hidden className="flex justify-center gap-1 pt-1.5">
      {p.media.map((_, i) => <i key={i} className={cn("size-1.5 rounded-full", i === 0 ? "bg-state-info" : "bg-border")} />)}
    </div>
  ) : null;

  const words = (
    <div className="flex flex-col gap-2 px-2.5 py-2 [overflow-wrap:anywhere]">
      {parts.map((part, i) => (
        <p key={i}>
          {style.splitAt && parts.length > 1 ? <span className="mr-1 text-muted-foreground">{i + 1}/{parts.length}</span> : null}
          {style.captionName && i === 0 ? <b className="mr-1">{p.accountName}</b> : null}
          <Words text={part} tagLinks={style.hashtagLinks} />
          {fold.cut ? <>{"… "}<button type="button" onClick={() => setOpenedFor(whole[0]!)} className="font-medium text-muted-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring">see more</button></> : null}
        </p>
      ))}
      {tags.length > 0 && !fold.cut ? <p><Words text={tags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")} tagLinks={style.hashtagLinks} /></p> : null}
    </div>
  );

  const card = style.linkCard && p.link ? (
    <div className="mx-2.5 mb-2.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs">
      <span className="text-muted-foreground">{p.link.domain}</span>
      {p.link.title ? <b className="block font-semibold">{p.link.title}</b> : null}
    </div>
  ) : null;

  return (
    <figure aria-label={`${name} preview`} data-slot="channel-preview" data-channel={entry?.key ?? p.channel} className={cn("m-0 flex w-full max-w-[340px] flex-col overflow-hidden rounded-xl border bg-card text-[0.8125rem]", p.className)}>
      <figcaption className="flex items-center gap-2 px-2.5 py-2">
        <span aria-hidden className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-muted text-micro font-semibold">{p.accountName.slice(0, 2).toUpperCase()}</span>
        <span className="flex min-w-0 flex-1 flex-col leading-snug">
          <b className="truncate font-semibold">{p.accountName}</b>
          {sub ? <span className="truncate text-micro text-muted-foreground">{sub}</span> : null}
        </span>
        <span aria-hidden><ChannelLogo channel={p.channel} size={16} /></span>
      </figcaption>
      {style.textPosition === "after" ? <>{picture}{dots}{words}{card}</> : <>{words}{picture}{dots}{card}</>}
      {p.firstComment && style.showFirstComment ? <p className="mx-2.5 mb-2.5 border-t pt-2 text-xs text-muted-foreground"><b className="font-semibold text-foreground">First comment: </b>{p.firstComment}</p> : null}
    </figure>
  );
}
