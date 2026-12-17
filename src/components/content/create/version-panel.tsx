"use client";

import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { PriceButton } from "@/components/console/price-button";
import { channelName } from "@/lib/channel-catalogue";
import { PLATFORM_LIMITS } from "@/components/composer/types";
import { useRepurposeQuote } from "@/hooks/use-repurpose-quote";
import { hasOwnEdits, isLocked, isStale, type PageVersion } from "@/lib/content-create-versions";
import { PhotosRow } from "./photos-row";
import type { Session } from "./use-create-session";

const X_LIMIT = PLATFORM_LIMITS.x.maxChars;
const limitOf = (platform: string): number | null => (platform in PLATFORM_LIMITS ? PLATFORM_LIMITS[platform as keyof typeof PLATFORM_LIMITS].maxChars : null);

/** The words the version will say, as the channel will show them: the preview. */
function Preview({ v, name }: { v: PageVersion; name: string }) {
  return (
    <div className="space-y-2 rounded-lg border bg-card p-3" aria-label={`${name} preview`}>
      <p className="whitespace-pre-wrap text-sm">{v.text}</p>
      {(v.thread ?? []).filter((t) => t.trim()).map((t, i) => (
        <p key={i} className="whitespace-pre-wrap border-l-2 pl-3 text-sm text-muted-foreground">{t}</p>
      ))}
      {v.mediaUrls.length > 0 && <p className="text-xs text-muted-foreground">{v.mediaUrls.length} photo{v.mediaUrls.length === 1 ? "" : "s"} attached</p>}
    </div>
  );
}

/**
 * One tab's content: the original (the box for the post) or a version written for one channel. A locked version (scheduled or published) is shown and never changed.
 * Everything that costs shows its price from the quote before the press, and a press writes only the one channel.
 */
export function VersionPanel({ s, v, bestTime }: { s: Session; v: PageVersion; bestTime: string | null }) {
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const name = channelName(v.platform);
  const locked = isLocked(v.state);
  const stale = !v.original && isStale(v, s.curHash);
  const quote = useRepurposeQuote([v.platform], !v.original && !locked);
  const peaks = quote.quote?.channels.find((c) => c.channel === v.platform)?.peaks;
  const limit = limitOf(v.platform);
  const count = v.text.trim().length;
  const busy = s.busy !== "idle";
  const problems = s.problems(v);

  return (
    <section className="space-y-4" aria-label={`${name} ${v.original ? "original" : "version"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <ChannelLogo channel={v.platform} showName />
        {v.original && <StatusPill tone="info">Original</StatusPill>}
        {v.state === "scheduled" && <StatusPill tone="info">Scheduled</StatusPill>}
        {v.state === "published" && <StatusPill tone="ok">Published</StatusPill>}
        {v.state === "failed" && <StatusPill tone="crit">Did not go out</StatusPill>}
        {!locked && (
          <div className="ml-auto inline-flex rounded-md border p-0.5" role="group" aria-label="Edit or preview">
            {(["edit", "preview"] as const).map((m) => (
              <Button key={m} type="button" size="sm" variant={mode === m ? "secondary" : "ghost"} aria-pressed={mode === m} className="h-7 px-2.5 text-xs" onClick={() => setMode(m)}>
                {m === "edit" ? "Edit" : "Preview"}
              </Button>
            ))}
          </div>
        )}
      </div>

      {v.whatChanged && !v.original && (
        <p className="text-sm text-muted-foreground">
          <strong className="font-semibold text-foreground">What changed.</strong> {v.whatChanged}
        </p>
      )}

      {stale && (
        <div role="status" className="space-y-2 rounded-lg border border-warning bg-warning/10 px-3.5 py-2.5 text-sm">
          <p>
            <strong className="font-semibold">The original changed after this was written.</strong> Nothing here has changed by itself.
            {hasOwnEdits(v) && " You edited this version, so updating replaces your words."}
          </p>
          <div className="flex flex-wrap gap-2">
            <PriceButton size="sm" price={peaks} disabled={busy || quote.unavailable || quote.loading} onClick={() => void s.write([v.platform], quote.tokens, "update")}>
              Update from original
            </PriceButton>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.keep(v.platform)}>Keep as it is</Button>
          </div>
        </div>
      )}

      {v.state === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint">
          <span className="min-w-0 flex-1">{name} did not take it. {v.failReason ?? "Nothing was posted there."}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.retry(v.platform)}>Try {name} again</Button>
        </div>
      )}

      {mode === "preview" && !locked ? (
        <Preview v={v} name={name} />
      ) : v.original ? (
        <Textarea
          aria-label="Your post"
          value={s.text}
          disabled={locked}
          onChange={(e) => s.setText(e.target.value)}
          placeholder="Write the post. Repurpose writes it for your other channels."
          className="min-h-48"
        />
      ) : (
        <Textarea aria-label={`${name} post`} value={v.text} disabled={locked} onChange={(e) => s.setVersionText(v.platform, e.target.value)} className="min-h-40" />
      )}

      {v.platform === "x" && !v.original && v.thread && (mode === "edit" || locked) && (
        <fieldset className="space-y-2" aria-label="X thread">
          <legend className="text-sm font-medium">X thread</legend>
          {v.thread.map((part, i) => {
            const n = part.trim().length;
            const over = n > X_LIMIT;
            return (
              <div key={i} className="space-y-1">
                <div className="flex items-center gap-2">
                  <label htmlFor={`x-thread-${i}`} className="text-xs text-muted-foreground">Part {i + 1}</label>
                  <span className={`ml-auto text-xs ${over ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{n.toLocaleString("en-US")} / {X_LIMIT}</span>
                  {!locked && (
                    <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={(v.thread?.length ?? 0) <= 1} onClick={() => s.setVersionThread("x", (v.thread ?? []).filter((_, j) => j !== i))}>
                      Remove part {i + 1}
                    </Button>
                  )}
                </div>
                <Textarea id={`x-thread-${i}`} value={part} disabled={locked} aria-invalid={over} onChange={(e) => s.setVersionThread("x", (v.thread ?? []).map((t, j) => (j === i ? e.target.value : t)))} className="min-h-16" />
              </div>
            );
          })}
          {!locked && (
            <Button type="button" size="sm" variant="outline" onClick={() => s.setVersionThread("x", [...(v.thread ?? []), ""])}>
              Add a part
            </Button>
          )}
        </fieldset>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <PhotosRow channel={v.platform} name={name} urls={v.mediaUrls} locked={locked} onChange={(urls) => s.setVersionMedia(v.platform, urls)} />
        {limit && <span className={`text-xs ${count > limit ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{count.toLocaleString("en-US")} / {limit.toLocaleString("en-US")}</span>}
      </div>

      {!locked && problems.length > 0 && count > 0 && <p role="alert" className="text-sm text-destructive-on-tint">{problems.join(" ")}</p>}

      {!locked && (
        <div className="space-y-1">
          <label htmlFor={`time-${v.platform}`} className="text-sm font-medium">Goes out</label>
          <input
            id={`time-${v.platform}`}
            type="datetime-local"
            value={v.time}
            onChange={(e) => s.setTime(v.platform, e.target.value)}
            className="block h-9 w-full max-w-64 rounded-md border bg-background px-2 text-sm"
          />
          {bestTime && <p className="text-xs text-muted-foreground">{bestTime}</p>}
        </div>
      )}

      {!v.original && !locked && (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <PriceButton size="sm" variant="outline" price={peaks} disabled={busy || quote.unavailable || quote.loading} onClick={() => void s.write([v.platform], quote.tokens, "again")}>
            Write again
          </PriceButton>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.remove(v.platform)}>Remove</Button>
          <Button size="sm" variant="outline" disabled={busy || problems.length > 0} onClick={() => void s.schedule([v.platform])}>Schedule only this</Button>
        </div>
      )}
      {v.original && !locked && (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <Button size="sm" variant="outline" disabled={busy || problems.length > 0 || !s.text.trim()} onClick={() => void s.schedule([v.platform])}>Schedule only this</Button>
        </div>
      )}
      {quote.unavailable && !v.original && !locked && <p className="text-xs text-muted-foreground">The price could not be read, so writing is off for now. <button type="button" className="underline" onClick={quote.retry}>Ask again</button></p>}
    </section>
  );
}
