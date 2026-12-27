"use client";

import { useState } from "react";
import Link from "next/link";
import { CONNECTION_WORDS } from "@/lib/channel-connection";
import { CONNECT_A_CHANNEL } from "@/lib/content-nav";
import { reconnectHref } from "@/lib/integrations-connect";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { PriceButton } from "@/components/console/price-button";
import { PLATFORM_LIMITS } from "@/components/composer/types";
import { useRepurposeQuote } from "@/hooks/use-repurpose-quote";
import { blogProblems, hasOwnEdits, isLocked, isStale, type PageVersion, versionName, versionWords } from "@/lib/content-create-versions";
import { OneVersionConfirm, RetryButton } from "./confirm-box";
import { PhotosRow } from "./photos-row";
import { PublishedArticle, PublishSettings } from "./publish-settings";
import { PostCheckCard } from "./post-check-card";
import { VersionPreview } from "./version-preview";
import type { Session } from "./use-create-session";
import { fmtNum } from "@/lib/number-format";

const X_LIMIT = PLATFORM_LIMITS.x.maxChars;
const limitOf = (platform: string): number | null => (platform in PLATFORM_LIMITS ? PLATFORM_LIMITS[platform as keyof typeof PLATFORM_LIMITS].maxChars : null);

/** The article as it will read: the title, then the body in paragraphs. Plain text only: the words are never run as markup here. */
function ArticlePreview({ v }: { v: PageVersion }) {
  const paras = v.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return (
    <article className="space-y-3 rounded-lg border bg-card p-4" aria-label="Article preview">
      <h3 className="font-display text-lg font-semibold">{v.blog?.title || "Untitled"}</h3>
      {paras.map((p, i) => <p key={i} className="whitespace-pre-wrap text-sm">{p}</p>)}
    </article>
  );
}

/**
 * A blog article, written into the draft as its own tab: a title and a body, Edit or Preview. It is not scheduled to a social channel. Schedule and Publish now go through the site's own
 * publisher (the same path as any blog post); with no site connected the one way on is Needs your OK.
 */
function ArticlePanel({ s, v, bestTime }: { s: Session; v: PageVersion; bestTime: string | null }) {
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const name = versionName(v.platform);
  const locked = isLocked(v.state);
  const quote = useRepurposeQuote([v.platform], !locked);
  const peaks = quote.quote?.channels.find((c) => c.channel === v.platform)?.peaks;
  const busy = s.busy !== "idle" || s.viewerNote !== null;
  const problems = s.problems(v);
  const connected = s.blogConnected.includes(v.platform);
  // a WordPress article is timed in its publish settings; an older plugin has none there, so it keeps the date box every article had
  const timedHere = v.platform !== "wordpress" || s.wp.data?.state === "old_plugin";
  // Needs your OK publishes a WordPress article's title and text alone, so what was chosen for it is said to be left behind before it is sent
  // said only once the site is read as not connected, never while the list is loading or unread
  const leftBehind = v.platform === "wordpress" && !connected && s.blogStates[v.platform] !== "unknown" && (v.mediaUrls.length > 0 || !!v.timeTouched || Object.entries(v.blog?.publish ?? {}).some(([k, x]) => k !== "connectionId" && x !== undefined));
  return (
    <section className="space-y-4" aria-label={`${name} article`}>
      <div className="flex flex-wrap items-center gap-2">
        <ChannelLogo channel={v.platform} showName />
        <StatusPill tone="info">Article</StatusPill>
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
      {v.whatChanged && <p className="text-sm text-muted-foreground"><strong className="font-semibold text-foreground">What changed.</strong> {v.whatChanged}</p>}
      {v.state === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive-on-tint">
          <span className="min-w-0 flex-1">{name} did not take it. {v.failReason ?? "Nothing was posted there."}</span>
          <RetryButton s={s} v={v} />
        </div>
      )}
      {mode === "preview" && !locked ? (
        <ArticlePreview v={v} />
      ) : (
        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={`title-${v.platform}`} className="text-sm font-medium">Title</label>
            <input id={`title-${v.platform}`} value={v.blog?.title ?? ""} disabled={locked} onChange={(e) => s.setVersionTitle(v.platform, e.target.value)} className="block h-9 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-60" />
          </div>
          <Textarea aria-label={`${name} article body`} value={v.text} disabled={locked} onChange={(e) => s.setVersionText(v.platform, e.target.value)} className="min-h-72" />
        </div>
      )}
      {/* what is wrong with the article itself; why its site stops it is said by the publish settings below */}
      {!locked && blogProblems(v).length > 0 && <p role="alert" className="text-sm text-destructive-on-tint">{blogProblems(v).join(" ")}</p>}
      {v.platform === "wordpress" && v.state === "published" && <PublishedArticle s={s} v={v} />}
      {!locked && connected && v.platform === "wordpress" && <PublishSettings s={s} v={v} bestTime={bestTime} problems={problems} />}
      {!locked && connected && timedHere && (
        <div className="space-y-1">
          <label htmlFor={`time-${v.platform}`} className="text-sm font-medium">Goes out <span className="font-normal text-muted-foreground">· {s.zone.name}</span></label>
          <input id={`time-${v.platform}`} type="datetime-local" value={v.time} onChange={(e) => s.setTime(v.platform, e.target.value)} className="block h-9 w-full max-w-64 rounded-md border bg-background px-2 text-sm" />
          {bestTime && <p className="text-xs text-muted-foreground">{bestTime}</p>}
        </div>
      )}
      {/* ★ A3-12: a site whose login needs renewing says so in the one connection rule's words and offers Reconnect (back to Create); only a site read as never connected says "not connected"; a list not read yet says so, never "not connected". */}
      {!locked && !connected && s.blogStates[v.platform] === "unknown" && (
        <p role="status" className="text-sm text-muted-foreground">
          {s.integrationsFailed ? (
            <>Could not read whether {name} is connected. <Button type="button" size="sm" variant="outline" className="ml-1 h-7 px-2 text-xs" onClick={s.retryIntegrations}>Try again</Button></>
          ) : (
            <>Reading whether {name} is connected.</>
          )}
        </p>
      )}
      {!locked && !connected && s.blogStates[v.platform] === "needs_reconnect" && (
        <p role="status" className="text-sm text-muted-foreground">
          {name}: {CONNECTION_WORDS.needs_reconnect}, so this article cannot be published from here. Send it to Needs your OK to keep it, or{" "}
          <Link href={reconnectHref("/dashboard/content/create", v.platform)} className="font-medium text-foreground underline">Reconnect</Link> the site first.
        </p>
      )}
      {!locked && !connected && s.blogStates[v.platform] !== "unknown" && s.blogStates[v.platform] !== "needs_reconnect" && <p role="status" className="text-sm text-muted-foreground">{name} is not connected, so this article cannot be published from here. Send it to Needs your OK to keep it, or <Link href={CONNECT_A_CHANNEL} className="font-medium text-foreground underline">connect the site</Link> first.</p>}
      {!locked && (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {hasOwnEdits(v) && <p className="basis-full text-xs text-muted-foreground">You edited this version, so writing it again replaces your words.</p>}
          <PriceButton size="sm" variant="outline" price={peaks} disabled={busy || quote.unavailable || quote.loading} onClick={() => void s.write([v.platform], quote.tokens, "again")}>Write again</PriceButton>
          {connected && timedHere && <OneVersionConfirm s={s} v={v} kind="sch" label="Schedule only this" disabled={problems.length > 0} />}
          {leftBehind && <p className="basis-full text-xs text-muted-foreground">Only the title and text go with it. The category, author, date and other publish settings are not kept.</p>}
          {!connected && <Button size="sm" variant="outline" disabled={busy || problems.length > 0} onClick={() => void s.sendForApproval(v.platform)}>Send to Needs your OK</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.remove(v.platform)}>Remove</Button>
        </div>
      )}
    </section>
  );
}

/**
 * One tab's content: the original (the box for the post) or a version written for one channel. A locked version (scheduled or published) is shown and never changed.
 * Everything that costs shows its price from the quote before the press, and a press writes only the one channel.
 */
export function VersionPanel({ s, v, bestTime }: { s: Session; v: PageVersion; bestTime: string | null }) {
  if (v.blog) return <ArticlePanel s={s} v={v} bestTime={bestTime} />;
  return <PostPanel s={s} v={v} bestTime={bestTime} />;
}

function PostPanel({ s, v, bestTime }: { s: Session; v: PageVersion; bestTime: string | null }) {
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const name = versionName(v.platform);
  const locked = isLocked(v.state);
  const stale = !v.original && isStale(v, s.curHash);
  const quote = useRepurposeQuote([v.platform], !v.original && !locked);
  const peaks = quote.quote?.channels.find((c) => c.channel === v.platform)?.peaks;
  const limit = limitOf(v.platform);
  const count = versionWords(v.platform, v).text.trim().length;
  const busy = s.busy !== "idle" || s.viewerNote !== null;
  // The non-empty parts of an X thread (the first post is `v.text`).
  const threadParts = v.platform === "x" && !v.original && v.thread ? v.thread.filter((t) => t.trim()) : [];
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
          <RetryButton s={s} v={v} />
        </div>
      )}

      {mode === "preview" && !locked ? (
        <VersionPreview s={s} v={v} />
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
                  <span className={`ml-auto text-xs ${over ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{fmtNum(n)} / {X_LIMIT}</span>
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

      {/* Preview shows the pictures inside the post as the channel draws them; the box to add or remove them is Edit's */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {mode === "edit" || locked ? <PhotosRow channel={v.platform} name={name} urls={v.mediaUrls} locked={locked} onChange={(urls) => s.setVersionMedia(v.platform, urls)} /> : <span />}
        {limit && <span className={`text-xs ${count > limit ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{fmtNum(count)} / {fmtNum(limit)}</span>}
      </div>

      {!locked && problems.length > 0 && count > 0 && <p role="alert" className="text-sm text-destructive-on-tint">{problems.join(" ")}</p>}

      {/* The post check: a free score for the hook, body and call to action, and the rewrites (Improve, Shorten, Expand, Change tone), under the box it is about. */}
      {!locked && (
        <div hidden={mode !== "edit"}>
          <PostCheckCard
            platform={v.platform}
            name={name}
            text={v.original ? s.text : v.text}
            // An X thread is one post to the reader: checked as a whole (the parts joined). Its rewrites are off, because a rewrite of the first post alone would reshape a thread it does not see.
            checkText={threadParts.length > 0 ? [v.text, ...threadParts].join("\n\n") : undefined}
            rewriteBlocked={threadParts.length > 0 ? "This is a thread of several posts. Edit each part yourself; rewrites work on a single post." : undefined}
            liveText={() => s.liveTextOf(v.platform)}
            onRunning={(on) => s.markRewriting(v.platform, on)}
            disabled={busy}
            onApply={(next) => (v.original ? s.setText(next) : s.setVersionText(v.platform, next))}
          />
        </div>
      )}

      {!locked && (
        <div className="space-y-1">
          <label htmlFor={`time-${v.platform}`} className="text-sm font-medium">Goes out <span className="font-normal text-muted-foreground">· {s.zone.name}</span></label>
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
          {hasOwnEdits(v) && <p className="basis-full text-xs text-muted-foreground">You edited this version, so writing it again replaces your words.</p>}
          <PriceButton size="sm" variant="outline" price={peaks} disabled={busy || quote.unavailable || quote.loading} onClick={() => void s.write([v.platform], quote.tokens, "again")}>
            Write again
          </PriceButton>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void s.remove(v.platform)}>Remove</Button>
          <OneVersionConfirm s={s} v={v} kind="sch" label="Schedule only this" disabled={problems.length > 0} />
        </div>
      )}
      {v.original && !locked && (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          <OneVersionConfirm s={s} v={v} kind="sch" label="Schedule only this" disabled={problems.length > 0 || !s.text.trim()} />
        </div>
      )}
      {quote.unavailable && !v.original && !locked && <p className="text-xs text-muted-foreground">The price could not be read, so writing is off for now. <button type="button" className="underline" onClick={quote.retry}>Ask again</button></p>}
    </section>
  );
}
