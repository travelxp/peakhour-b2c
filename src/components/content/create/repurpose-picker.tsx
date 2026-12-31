"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { PriceButton } from "@/components/console/price-button";
import { useRepurposeQuote } from "@/hooks/use-repurpose-quote";
import { useMainBlog } from "@/hooks/use-main-blog";
import { versionName } from "@/lib/content-create-versions";
import type { Session } from "./use-create-session";
import { fmtNum } from "@/lib/number-format";

interface Candidate {
  channel: string;
  word: string;
  tone: "ok" | "gold" | "med";
  note?: string;
  recommended: boolean;
}

/**
 * "Choose channels to repurpose". Every channel shows its price before anything is written; the button shows the total of what is ticked, and only versions that were
 * written are charged. Channels that already have a version are not listed (Write again is on the version). A grey fit is listed, off, and can still be ticked.
 */
/** `onDone` gets the first channel written (to open its tab), or nothing when the merchant left without writing. */
export function RepurposePicker({ s, preset, onDone }: { s: Session; preset: string[]; onDone: (firstWritten?: string) => void }) {
  const taken = useMemo(() => new Set(s.all.map((v) => v.platform)), [s.all]);
  const main = useMainBlog({ enabled: s.blogConnected.length > 0, lite: true }).data?.mainBlog;
  const mainLost = main?.connected === false && s.blogConnected.some((c) => !taken.has(c));
  const candidates = useMemo<Candidate[]>(() => {
    const out: Candidate[] = s.fit.rows
      .filter((r) => !taken.has(r.channel))
      .map((r) => ({ channel: r.channel, word: r.word, tone: r.band === "green" ? "ok" : r.band === "amber" ? "gold" : "med", ...(r.rationale ? { note: r.rationale } : {}), recommended: r.recommended }));
    // A connected blog site gets an article as one more version (its own tab: title and body), priced as an article. It is never ticked for the merchant.
    // The main blog is listed first (L-6).
    for (const channel of [...s.blogConnected].sort((a, b) => Number(b === main?.channel) - Number(a === main?.channel))) {
      if (!taken.has(channel)) out.push({ channel, word: "Article", tone: "med", note: "A long article for your site, written from this post.", recommended: false });
    }
    return out;
  }, [s.fit.rows, s.blogConnected, taken, main?.channel]);

  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const ticked = candidates.filter((c) => (c.channel in choices ? choices[c.channel] : preset.includes(c.channel) || (preset.length === 0 && c.recommended))).map((c) => c.channel);
  const priceList = useRepurposeQuote(candidates.map((c) => c.channel), candidates.length > 0);
  const total = useRepurposeQuote(ticked, ticked.length > 0);
  const priceOf = (ch: string) => priceList.quote?.channels.find((c) => c.channel === ch)?.peaks;
  const busy = s.busy !== "idle" || s.viewerNote !== null;
  const canWrite = ticked.length > 0 && !!total.quote && !busy && s.text.trim().length > 0;

  return (
    <section aria-label="Choose channels to repurpose" className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-semibold">Repurpose for other channels</h2>
        <p className="text-sm text-muted-foreground">Peakhour writes a version for each channel you tick. You see the price first and are charged only for the versions written.</p>
      </div>
      {mainLost && <p role="alert" className="text-sm text-destructive-on-tint">Peakhour cannot publish to your main blog right now. Choose where this article goes, or change the main blog in Connected accounts.</p>}
      {s.fit.failed && <p role="status" className="text-sm text-muted-foreground">The channel fit could not be read, so nothing is ticked for you. Choose the channels yourself.</p>}
      {s.fit.pending && candidates.length === 0 && <p role="status" className="text-sm text-muted-foreground">Reading which channels suit this post.</p>}
      {candidates.length === 0 && !s.fit.pending && <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Every connected channel already has a version. Write again from its tab, or connect another channel in Settings.</p>}
      <ul className="divide-y rounded-lg border">
        {candidates.map((c) => {
          const id = `rp-${c.channel}`;
          const on = ticked.includes(c.channel);
          const price = priceOf(c.channel);
          return (
            <li key={c.channel} className="flex items-start gap-3 p-3">
              <Checkbox id={id} checked={on} onCheckedChange={(v) => setChoices((p) => ({ ...p, [c.channel]: v === true }))} className="mt-1" />
              <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer space-y-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <ChannelLogo channel={c.channel} showName />
                  <StatusPill tone={c.tone}>{c.word}</StatusPill>
                </span>
                {c.note && <span className="block text-xs text-muted-foreground">{c.note}</span>}
              </label>
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground" aria-label={`${versionName(c.channel)} price`}>
                {price === undefined ? (priceList.unavailable ? "Price unavailable" : "...") : price === 0 ? "Free" : `${fmtNum(price)} Peaks`}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <PriceButton price={total.quote ? (total.quote.free ? 0 : total.quote.totalPeaks) : undefined} disabled={!canWrite} onClick={async () => { const written = await s.write(ticked, total.tokens, "add"); if (written.length > 0) onDone(written[0]); }}>
          {s.busy === "writing" ? "Writing" : `Write ${ticked.length} version${ticked.length === 1 ? "" : "s"}`}
        </PriceButton>
        <Button variant="ghost" onClick={() => onDone()}>Not now</Button>
        <span className="text-xs text-muted-foreground">Charged only for versions written.</span>
      </div>
      {ticked.length > 0 && total.unavailable && <p role="alert" className="text-sm text-destructive-on-tint">The price could not be read, so nothing will be written. <button type="button" className="underline" onClick={total.retry}>Ask again</button></p>}
    </section>
  );
}
