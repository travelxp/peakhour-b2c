"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useRoleNote } from "@/hooks/use-role-abilities";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PostMedia, usePostMedia } from "@/components/composer/post-media";
import { PLATFORM_LIMITS } from "@/components/composer/types";
import { SchedulerComposer } from "@/components/scheduler/scheduler-composer";
import { ChannelLogo } from "@/components/console/channel-logo";
import { ConfirmAction } from "@/components/console/confirm-action";
import { EmptyState, ErrorState } from "@/components/console/page-states";
import { PriceButton } from "@/components/console/price-button";
import { StatusPill, type StatusTone } from "@/components/console/status-pill";
import { priceLabel } from "@/components/console/price";
import { useActionCost } from "@/components/dashboard/action-cost";
import { useLinkedInIdentity } from "@/app/(site)/dashboard/content/linkedin/_components/composer-identity";
import { createDraft } from "@/lib/api/content";
import { rewriteContent } from "@/lib/api/content";
import { recommendPlatforms } from "@/lib/api/repurpose";
import { xApi } from "@/lib/api/x";
import { scheduler } from "@/lib/scheduler/client";
import { commitNow, isRefusal, refreshQueued, sendAllNow, settlePolling, type NowPlan } from "@/lib/scheduler/publish-now";
import { createKeyKeeper } from "@/lib/scheduler/idempotency-key";
import { sourceTextHash } from "@/lib/scheduler/source-hash";
import type { CommitPlanRequest, CommitPlanResponse } from "@/lib/scheduler/types";
import { buildAuthorOptions } from "@/lib/linkedin-composer";
import { metaComposeTargets } from "@/lib/meta-compose";
import { contentHubIntegrationsQuery } from "@/lib/nav-queries";
import { channelName } from "@/lib/channel-catalogue";
import { consolePriceOf } from "@/lib/content-console";
import type { ComposeChannel } from "@/lib/compose-channel";
import { seedChoices, buildChannels, channelProblems, confirmSentence, publishConfirmSentence, publishVerb, publishedTitle, fitRows, postTitle, schedulePrice, scheduleVerb, tickedChannels, type FitRow } from "@/lib/content-create";
import { useAuth } from "@/providers/auth-provider";
import { CONTENT_CALENDAR } from "@/lib/content-nav";
import Link from "next/link";

/**
 * The one composer (Console redesign, Content > Create). Write once; channel fit pre-ticks the channels where the post should do well and the
 * merchant's own tick always wins; a preview per channel; and Schedule asks first, saying what goes where and what it costs.
 * It replaces the four per-channel composers on this page (they stay inside their channel pages for their extra options).
 */

const TONE: Record<FitRow["band"], StatusTone> = { green: "ok", amber: "info", grey: "med", none: "lock" };

export function UnifiedComposer({ seedText = "", seedLabel, seedChannel }: { seedText?: string; seedLabel?: string; seedChannel?: string }) {
  const qc = useQueryClient();
  const { business } = useAuth();
  const [text, setText] = useState(seedText);
  const [choices, setChoices] = useState<Record<string, boolean>>(() => seedChoices(seedChannel));
  const [previewOf, setPreviewOf] = useState<ComposeChannel | null>(null);
  const [step, setStep] = useState<"edit" | "schedule">("edit");
  const [authorKey, setAuthorKey] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [done, setDone] = useState<CommitPlanResponse | null>(null);
  // Publish now: the plan it created (once it exists the post is on the calendar and is never committed again) and what each channel said.
  const [now, setNow] = useState<NowPlan | null>(null);
  const nowRef = useRef<NowPlan | null>(null);
  const nowBusy = useRef(false);
  const [publishing, setPublishing] = useState(false);
  const [publishAsk, setPublishAsk] = useState(false);
  const viewerNote = useRoleNote("edit", "publish, schedule or reply");
  // One Idempotency-Key per post, kept across retries of the same post, so a commit whose reply was lost is never made twice.
  const scheduleKeys = useRef(createKeyKeeper());
  const nowKeys = useRef(createKeyKeeper());
  const pollTries = useRef(0);
  // From the moment Publish now is confirmed, and once its plan exists, nothing the post is made of can change: an edit would look as if it would be sent.
  const locked = publishing || now !== null;

  // seed text arrives after mount (query string): take it once, never over the merchant's own typing
  const seeded = useRef(seedText !== "");
  useEffect(() => {
    if (!seeded.current && seedText) {
      seeded.current = true;
      setText(seedText);
    }
  }, [seedText]);

  const integrations = useQuery(contentHubIntegrationsQuery);
  const identity = useLinkedInIdentity();
  const connected = useMemo<ComposeChannel[]>(() => {
    const rows = integrations.data?.integrations ?? [];
    const has = (p: string) => rows.some((r) => r.provider === p && r.connected === true);
    const out: ComposeChannel[] = [];
    if (has("linkedin_content") || identity.data) out.push("linkedin");
    const meta = metaComposeTargets(rows).map((t) => t.channel);
    if (meta.includes("instagram")) out.push("instagram");
    if (meta.includes("facebook")) out.push("facebook");
    if (has("x")) out.push("x");
    if (meta.includes("threads")) out.push("threads");
    return out;
  }, [integrations.data, identity.data]);

  const media = usePostMedia(connected.includes("instagram") ? "instagram" : (connected[0] ?? "linkedin"), { disabled: locked });
  const mediaItems = useMemo(() => media.media.map((m) => ({ url: m.url, mime: m.mime })), [media.media]);

  // Channel fit: asked after the merchant pauses typing, never on every key.
  const [fitText, setFitText] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setFitText(text.trim()), 900);
    return () => clearTimeout(t);
  }, [text]);
  const fit = useQuery({
    queryKey: ["content-create-fit", fitText, mediaItems.length > 0],
    enabled: fitText.length >= 20 && connected.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => recommendPlatforms({ type: "ad_hoc", title: fitText.slice(0, 80), text: fitText, hasMedia: mediaItems.length > 0 }),
  });
  const rows = useMemo(() => fitRows(connected, fit.data?.recommendations), [connected, fit.data]);
  const ticked = useMemo(() => tickedChannels(rows, choices), [rows, choices]);

  const liIdentity = identity.data;
  const authorOptions = useMemo(() => (liIdentity ? buildAuthorOptions(liIdentity) : []), [liIdentity]);
  const activeAuthor = authorKey ?? (liIdentity?.activePageId ? `org:${liIdentity.activePageId}` : authorOptions[0]?.value) ?? null;
  const authorPersonUrn = liIdentity?.person.urn;
  const author = useMemo(() => (authorPersonUrn && activeAuthor && authorOptions.some((o) => o.value === activeAuthor) ? { authorKey: activeAuthor, personUrn: authorPersonUrn } : null), [authorPersonUrn, activeAuthor, authorOptions]);

  const problems = useMemo(() => Object.fromEntries(ticked.map((c) => [c, channelProblems(c, text, mediaItems)])), [ticked, text, mediaItems]);
  const blockers = ticked.flatMap((c) => (problems[c] ?? []).map((p) => `${channelName(c)}: ${p}`));
  if (ticked.includes("linkedin") && !author) blockers.push("LinkedIn: choose who it posts as.");
  const channelsPayload = useMemo(() => buildChannels(ticked, text, mediaItems, author), [ticked, text, mediaItems, author]);

  const xQuote = useQuery({
    queryKey: ["content-create-x-quote", text.trim()],
    enabled: ticked.includes("x") && text.trim().length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: () => xApi.quote([text.trim()]),
  });
  const xPeaks = xQuote.data?.total ?? null;
  const price = schedulePrice(ticked, xPeaks);

  const rewriteCost = useActionCost("composerRewrite");
  const rewritePrice = consolePriceOf(rewriteCost);

  async function rewriteOpening() {
    const first = ticked[0] ?? connected[0] ?? "linkedin";
    setRewriting(true);
    try {
      const res = await rewriteContent({ op: "redraft", text, platform: first });
      if (!res.insert && res.text.trim()) setText(res.text);
      toast.success("Rewrote the post. Read it before you schedule.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't rewrite the post. You were not charged.");
    } finally {
      setRewriting(false);
    }
  }

  async function saveDraft() {
    if (!text.trim()) return;
    setSavingDraft(true);
    try {
      await createDraft({ text: text.trim(), channel: ticked[0] ?? connected[0] ?? "linkedin", contentCategory: "social_post" });
      toast.success("Draft saved. Find it in Needs your OK.");
    } catch {
      toast.error("Couldn't save the draft. Your text is still here.");
    } finally {
      setSavingDraft(false);
    }
  }

  // Schedule asks first: the scheduler form commits through `commit`, which waits for the confirm below.
  const pending = useRef<{ body: CommitPlanRequest; resolve: (r: CommitPlanResponse) => void; reject: (e: Error) => void } | null>(null);
  const [confirmBody, setConfirmBody] = useState<CommitPlanRequest | null>(null);
  const [committing, setCommitting] = useState(false);
  const commit = (body: CommitPlanRequest) =>
    new Promise<CommitPlanResponse>((resolve, reject) => {
      pending.current = { body, resolve, reject };
      setConfirmBody(body);
    });
  async function confirmSchedule() {
    const p = pending.current;
    if (!p) return;
    // Claim the request before anything is awaited. Pressing the verb also closes the dialog, and that close reaches `cancelConfirm`
    // in this same tick: with the request already taken it finds nothing to reject (so a confirm never reports "Not scheduled"), and a
    // second press finds nothing to commit (so it never makes a duplicate).
    pending.current = null;
    setCommitting(true);
    try {
      p.resolve(await scheduler.commitPlan(p.body, { idempotencyKey: scheduleKeys.current.keyFor(p.body) }));
      scheduleKeys.current.clear();
    } catch (e) {
      // Only an answer from the api (a 4xx) proves nothing was scheduled. After a network error or a server error it may have been.
      p.reject(isRefusal(e) ? (e as Error) : new Error("We could not confirm it was scheduled. Press Schedule again: it will not make a second post, and your draft is still here."));
    } finally {
      setCommitting(false);
      setConfirmBody(null);
    }
  }
  function cancelConfirm(open: boolean) {
    if (open || committing) return;
    pending.current?.reject(new Error("Not scheduled. Back to editing."));
    pending.current = null;
    setConfirmBody(null);
  }

  /** Where each ticked channel posts, as the connection names it: the Page, the account, who LinkedIn posts as. */
  const whereNames = useMemo(() => {
    const rows = integrations.data?.integrations ?? [];
    const out: Partial<Record<ComposeChannel, string>> = {};
    for (const t of metaComposeTargets(rows)) if (t.postingTo) out[t.channel] = t.postingTo.replace(/^Posting to /, "");
    const li = authorOptions.find((o) => o.value === activeAuthor);
    if (li) out.linkedin = li.label;
    return out;
  }, [integrations.data, authorOptions, activeAuthor]);
  const publishWhere = ticked.map((c) => (whereNames[c] ? `${channelName(c)} (${whereNames[c]})` : channelName(c))).join(", ");

  // Publish now commits ONE plan for this minute, then sends each channel on its own. A retry sends only the channels that never reached
  // the api: the plan is never committed twice and a channel that went out is never sent twice.
  async function runPublishNow() {
    if (nowBusy.current) return;
    nowBusy.current = true;
    pollTries.current = 0;
    setPublishing(true);
    try {
      let plan = nowRef.current;
      if (!plan) {
        try {
          plan = await commitNow({ fingerprint: JSON.stringify({ text, channelsPayload }), keeper: nowKeys.current, title: postTitle(text), source, channels: channelsPayload });
        } catch (e) {
          // Only the api refusing (a 4xx) proves nothing was made. After a network or server error it may have been: pressing again repeats the same commit.
          toast.error(
            isRefusal(e)
              ? `${e instanceof Error && e.message ? e.message.replace(/[.\s]+$/, "") : "The post was not accepted"}. Nothing was published and your text is still here.`
              : "We could not confirm whether the post was made. Press Publish now again: it will not make a second post. Your text is still here.",
          );
          return;
        }
        nowRef.current = plan;
        setNow(plan);
      }
      const next = await sendAllNow(plan);
      nowRef.current = next;
      setNow(next);
      void qc.invalidateQueries({ queryKey: ["scheduler:items"] });
      if (next.entries.length > 0 && next.entries.every((e) => e.state === "published")) {
        for (const c of ["facebook", "instagram"]) void qc.invalidateQueries({ queryKey: ["meta-content", c, "posts"] });
        toast.success(publishedTitle(next.entries.map((e) => e.label)));
      }
    } finally {
      nowBusy.current = false;
      setPublishing(false);
    }
  }
  // An item still being sent, or waiting to retry, is read back a few times so the screen follows it instead of staying on "Will retry".
  useEffect(() => {
    if (!now || publishing || !now.entries.some((e) => e.state === "queued") || pollTries.current >= settlePolling.tries) return;
    const t = setTimeout(() => {
      pollTries.current += 1;
      void refreshQueued(now).then((next) => {
        if (nowBusy.current || next === now) return;
        nowRef.current = next;
        setNow(next);
      });
    }, settlePolling.delayMs);
    return () => clearTimeout(t);
  }, [now, publishing]);
  function startAnother() {
    pollTries.current = 0;
    nowRef.current = null;
    setNow(null);
    setText("");
    setStep("edit");
    media.clear();
    setChoices({});
  }

  const source = useMemo(() => ({ sourceType: "ad_hoc" as const, sourceTextHash: sourceTextHash(`${text}|${ticked.join(",")}`) }), [text, ticked]);

  if (now && now.entries.length > 0 && now.entries.every((e) => e.state === "published")) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4" role="status">
        <h2 className="font-display text-base font-semibold">{publishedTitle(now.entries.map((e) => e.label))}</h2>
        <p className="text-sm text-muted-foreground">It is live now, and it is in your calendar.</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link href={CONTENT_CALENDAR}>Open Calendar</Link></Button>
          <Button variant="outline" onClick={startAnother}>Write another</Button>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4" role="status">
        <h2 className="font-display text-base font-semibold">{scheduleVerb(done.scheduledItemIds.length).replace("Schedule", "Scheduled")}</h2>
        <p className="text-sm text-muted-foreground">They are in your calendar. Nothing more to do.</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link href={CONTENT_CALENDAR}>Open Calendar</Link></Button>
          <Button variant="outline" onClick={() => { setDone(null); setText(""); setStep("edit"); media.clear(); setChoices({}); }}>Write another</Button>
        </div>
      </div>
    );
  }

  if (!integrations.isPending && integrations.isError) {
    return <ErrorState what="your connected channels" onRetry={() => void integrations.refetch()} />;
  }
  if (!integrations.isPending && connected.length === 0) {
    return (
      <EmptyState
        title="No channel is connected yet"
        text="Connect a channel to write and schedule a post."
        action={<Button asChild variant="outline" size="sm"><Link href="/dashboard/integrations">Connect a channel</Link></Button>}
      />
    );
  }

  const previewChannel = previewOf && ticked.includes(previewOf) ? previewOf : (ticked[0] ?? null);
  const limit = previewChannel ? PLATFORM_LIMITS[previewChannel].maxChars : null;
  const count = text.trim().length;
  const retryable = now?.entries.some((e) => e.state === "unsent") ?? false;

  return (
    <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]" data-slot="unified-composer">
      <div className="flex min-w-0 flex-col gap-3.5">
        <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="create-post">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 id="create-post" className="font-display text-[0.9375rem] font-semibold">Post</h2>
            {seedLabel ? <span className="ml-auto text-sm text-muted-foreground">from Plan: &ldquo;{seedLabel}&rdquo;</span> : null}
          </div>
          <Textarea aria-labelledby="create-post" value={text} onChange={(e) => setText(e.target.value)} readOnly={locked} rows={8} placeholder="Write your post. Peakhour checks it against each channel before you schedule." />
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <PriceButton size="sm" variant="outline" price={rewritePrice} disabled={locked || !text.trim() || rewriting || rewritePrice === undefined} onClick={() => void rewriteOpening()}>
              {rewriting ? "Rewriting…" : "Rewrite the post"}
            </PriceButton>
            <span aria-live="polite">{count.toLocaleString("en-US")}{limit ? ` of ${limit.toLocaleString("en-US")} characters` : " characters"}</span>
          </div>
          <PostMedia state={media} hint="Photos and videos come from Drive." />
        </section>

        <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="create-preview">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="create-preview" className="font-display text-[0.9375rem] font-semibold">Preview</h2>
            <div role="group" aria-label="Preview channel" className="ml-auto flex flex-wrap gap-1">
              {ticked.map((c) => (
                <Button key={c} type="button" size="sm" variant={c === previewChannel ? "secondary" : "ghost"} aria-pressed={c === previewChannel} onClick={() => setPreviewOf(c)}>
                  {channelName(c)}
                </Button>
              ))}
            </div>
          </div>
          {previewChannel ? (
            <ChannelPreview channel={previewChannel} text={text} mediaCount={mediaItems.length} accountName={business?.name ?? ""} />
          ) : (
            <p className="text-sm text-muted-foreground">Tick a channel to see how the post will look there.</p>
          )}
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-3.5">
        <section className="flex flex-col gap-2.5 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="create-fit">
          <h2 id="create-fit" className="font-display text-[0.9375rem] font-semibold">Channel fit</h2>
          <p className="text-sm text-muted-foreground">
            {fit.isError
              ? "Couldn't read channel fit. Pick the channels yourself."
              : fit.isFetching
                ? "Reading how this post fits each channel…"
                : fitText.length < 20
                  ? "Write a few lines and Peakhour will suggest where it fits. Your own pick always wins."
                  : "Fit only pre-ticks channels. Your own pick always wins."}
          </p>
          {rows.map((r) => {
            const on = ticked.includes(r.channel);
            const id = `fit-${r.channel}`;
            return (
              <div key={r.channel} className="flex items-start gap-3 border-t pt-2.5 first:border-t-0 first:pt-0">
                <Switch id={id} checked={on} disabled={locked} onCheckedChange={(v) => setChoices((c) => ({ ...c, [r.channel]: v }))} className="mt-0.5" />
                <Label htmlFor={id} className="flex min-w-0 flex-1 flex-col gap-0.5 font-normal">
                  <span className="flex items-center gap-2 font-medium"><ChannelLogo channel={r.channel} showName /> <StatusPill tone={TONE[r.band]}>{r.word}</StatusPill></span>
                  {r.rationale ? <span className="text-sm text-muted-foreground">{r.rationale}</span> : null}
                  {on && (problems[r.channel] ?? []).length > 0 ? <span className="text-sm text-destructive-on-tint">{problems[r.channel]![0]}</span> : null}
                </Label>
              </div>
            );
          })}
        </section>

        {ticked.includes("linkedin") && authorOptions.length > 1 ? (
          <section className="flex flex-col gap-2 rounded-lg border bg-card px-4 py-3.5">
            <Label htmlFor="create-li-author" className="font-display text-[0.9375rem] font-semibold">LinkedIn posts as</Label>
            <Select value={activeAuthor ?? undefined} onValueChange={setAuthorKey} disabled={locked}>
              <SelectTrigger id="create-li-author"><SelectValue placeholder="Choose who posts" /></SelectTrigger>
              <SelectContent>
                {authorOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}{o.sublabel ? ` (${o.sublabel})` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </section>
        ) : null}

        <section className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3.5" aria-labelledby="create-when">
          <h2 id="create-when" className="font-display text-[0.9375rem] font-semibold">When</h2>
          {now ? (
            <>
              <ul className="flex flex-col gap-2 text-sm" aria-label="Where your post went" data-slot="publish-results">
                {now.entries.map((e) => (
                  <li key={e.itemId} className="flex flex-col gap-0.5 border-t pt-2 first:border-t-0 first:pt-0">
                    <span className="flex items-center gap-2 font-medium">
                      <ChannelLogo channel={(e.channel.startsWith("linkedin") ? "linkedin" : e.channel) as ComposeChannel} showName />
                      <StatusPill tone={e.state === "published" ? "ok" : e.state === "unsent" || e.state === "failed" ? "lock" : "info"}>
                        {e.state === "published" ? "Published" : e.state === "unsent" && publishing ? "Sending…" : e.state === "unsent" ? "Not confirmed" : e.state === "queued" ? "Will retry" : e.state === "waiting" ? "Waiting for approval" : "Not published"}
                      </StatusPill>
                    </span>
                    {e.message ? <span className="text-muted-foreground">{e.message}{" "}{e.reconnect ? <Link href="/dashboard/integrations" className="font-medium text-primary underline underline-offset-2">Open Connected accounts</Link> : null}</span> : null}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">The post is on your calendar, so it is not made twice. {retryable ? "Press Try again to send the channels that were not sent." : "The calendar is where the rest is followed."}</p>
              <div className="flex flex-wrap gap-2">
                {retryable ? <Button type="button" onClick={() => void runPublishNow()} disabled={publishing || viewerNote !== null}>{publishing ? "Publishing…" : "Try again"}</Button> : null}
                <Button asChild variant="outline"><Link href={CONTENT_CALENDAR}>Open Calendar</Link></Button>
                <Button type="button" variant="ghost" onClick={startAnother}>Start a new post</Button>
              </div>
            </>
          ) : step === "edit" ? (
            <>
              <p className="text-sm text-muted-foreground">Pick the time next. Peakhour shows your best time for each channel.</p>
              {blockers.length > 0 ? (
                <ul className="list-disc pl-5 text-sm text-destructive-on-tint">{blockers.slice(0, 4).map((b) => <li key={b}>{b}</li>)}</ul>
              ) : null}
              {viewerNote ? <p className="text-sm text-muted-foreground">{viewerNote}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => void saveDraft()} disabled={locked || !text.trim() || savingDraft}>Save draft</Button>
                <Button type="button" variant="outline" onClick={() => setStep("schedule")} disabled={locked || !text.trim() || ticked.length === 0 || blockers.length > 0}>Schedule</Button>
                <Button type="button" onClick={() => setPublishAsk(true)} disabled={!text.trim() || ticked.length === 0 || blockers.length > 0 || publishing || viewerNote !== null || (ticked.includes("x") && price === null)}>
                  {publishVerb(ticked.length)}
                </Button>
              </div>
            </>
          ) : (
            <>
              <SchedulerComposer
                source={source}
                title={postTitle(text)}
                channels={channelsPayload}
                commit={commit}
                hideListingOption={false}
                submitLabel={`${scheduleVerb(channelsPayload.length)} ${price === null ? "" : priceLabel(price)}`.trim()}
                onScheduled={(r) => { setDone(r); void qc.invalidateQueries({ queryKey: ["scheduler:items"] }); }}
              />
              <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setStep("edit")}>Back to editing</Button>
            </>
          )}
        </section>
      </div>

      <ConfirmAction
        open={confirmBody !== null}
        onOpenChange={cancelConfirm}
        title={`${scheduleVerb(confirmBody?.channels.length ?? ticked.length)}?`}
        what={confirmSentence(confirmBody?.channels.map((c) => c.channel) ?? ticked, channelName, xPeaks)}
        where={(confirmBody?.channels.map((c) => channelName(c.channel)) ?? []).join(", ")}
        cost={price === null ? "The price of the X post could not be read, so Peakhour will not send it until it can." : price}
        confirmLabel={scheduleVerb(confirmBody?.channels.length ?? ticked.length)}
        cancelLabel="Back to editing"
        pending={committing}
        onConfirm={() => void confirmSchedule()}
      />
      <ConfirmAction
        open={publishAsk}
        onOpenChange={setPublishAsk}
        title={`${publishVerb(ticked.length)}?`}
        what={publishConfirmSentence(ticked.map(channelName), xPeaks)}
        where={publishWhere}
        cost={price === null ? "The price of the X post could not be read, so Peakhour will not send it until it can." : price}
        confirmLabel={publishVerb(ticked.length)}
        cancelLabel="Back to editing"
        onConfirm={() => void runPublishNow()}
      />
    </div>
  );
}

/** How one channel will show the post: its cut-off, its photos and the account it posts as. Not a pixel copy. */
function ChannelPreview({ channel, text, mediaCount, accountName }: { channel: ComposeChannel; text: string; mediaCount: number; accountName: string }) {
  const cut = channel === "linkedin" ? 210 : channel === "instagram" ? 125 : channel === "x" ? 280 : channel === "threads" ? 500 : 480;
  const t = text.trim();
  const shown = t.length > cut ? `${t.slice(0, cut).trimEnd()}…` : t;
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-background p-3 text-sm" data-slot="channel-preview">
      <div className="flex items-center gap-2 font-medium"><ChannelLogo channel={channel} /> {accountName || channelName(channel)}</div>
      <p className="whitespace-pre-wrap">{shown || <span className="text-muted-foreground">Your post will show here.</span>}</p>
      {t.length > cut ? <p className="text-sm text-muted-foreground">{channelName(channel)} shows &ldquo;see more&rdquo; after this.</p> : null}
      {mediaCount > 0 ? <p className="text-sm text-muted-foreground">{mediaCount} {mediaCount === 1 ? "picture or video" : "pictures or videos"} from Drive</p> : null}
    </div>
  );
}
