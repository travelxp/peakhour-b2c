"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChannelLogo } from "@/components/console/channel-logo";
import { StatusPill } from "@/components/console/status-pill";
import { PriceButton } from "@/components/console/price-button";
import { channelName } from "@/lib/channel-catalogue";
import { useRepurposeQuote } from "@/hooks/use-repurpose-quote";
import { isBlogChannel } from "@/lib/content-create-versions";
import type { Session } from "./use-create-session";

interface Candidate {
  channel: string;
  word: string;
  tone: "ok" | "gold" | "med";
  note?: string;
  recommended: boolean;
  blog: boolean;
}

/**
 * "Choose channels to repurpose". Every channel shows its price before anything is written; the button shows the total of what is ticked, and only versions that were
 * written are charged. Channels that already have a version are not listed (Write again is on the version). A grey fit is listed, off, and can still be ticked.
 */
export function RepurposePicker({ s, preset, onDone }: { s: Session; preset: string[]; onDone: () => void }) {
  const taken = useMemo(() => new Set(s.all.map((v) => v.platform)), [s.all]);
  const candidates = useMemo<Candidate[]>(() => {
    const out: Candidate[] = s.fit.rows
      .filter((r) => !taken.has(r.channel))
      .map((r) => ({ channel: r.channel, word: r.word, tone: r.band === "green" ? "ok" : r.band === "amber" ? "gold" : "med", ...(r.rationale ? { note: r.rationale } : {}), recommended: r.recommended, blog: false }));
    for (const rec of s.fit.recommendations) {
      if (!isBlogChannel(rec.channel) || out.some((c) => c.channel === rec.channel)) continue;
      const grey = !!rec.hardBlocks?.length || rec.band === "grey";
      out.push({ channel: rec.channel, word: grey ? "Skip" : rec.band === "green" ? "Strong fit" : "Good fit", tone: grey ? "med" : rec.band === "green" ? "ok" : "gold", ...(rec.rationale ? { note: rec.rationale } : {}), recommended: !grey, blog: true });
    }
    return out;
  }, [s.fit.rows, s.fit.recommendations, taken]);

  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const ticked = candidates.filter((c) => (c.channel in choices ? choices[c.channel] : preset.includes(c.channel) || (preset.length === 0 && c.recommended))).map((c) => c.channel);
  const priceList = useRepurposeQuote(candidates.map((c) => c.channel), candidates.length > 0);
  const total = useRepurposeQuote(ticked, ticked.length > 0);
  const priceOf = (ch: string) => priceList.quote?.channels.find((c) => c.channel === ch)?.peaks;
  const busy = s.busy !== "idle";
  const canWrite = ticked.length > 0 && !!total.quote && !busy && s.text.trim().length > 0;

  return (
    <section aria-label="Choose channels to repurpose" className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-semibold">Repurpose for other channels</h2>
        <p className="text-sm text-muted-foreground">Peakhour writes a version for each channel you tick. You see the price first and are charged only for the versions written.</p>
      </div>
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
                  {c.blog && <span className="text-xs text-muted-foreground">article, reviewed in Needs your OK</span>}
                  <StatusPill tone={c.tone}>{c.word}</StatusPill>
                </span>
                {c.note && <span className="block text-xs text-muted-foreground">{c.note}</span>}
              </label>
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground" aria-label={`${channelName(c.channel)} price`}>
                {price === undefined ? (priceList.unavailable ? "Price unavailable" : "...") : price === 0 ? "Free" : `${price.toLocaleString("en-US")} Peaks`}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <PriceButton price={total.quote ? (total.quote.free ? 0 : total.quote.totalPeaks) : undefined} disabled={!canWrite} onClick={async () => { if (await s.write(ticked, total.tokens, "add")) onDone(); }}>
          {s.busy === "writing" ? "Writing" : `Write ${ticked.length} version${ticked.length === 1 ? "" : "s"}`}
        </PriceButton>
        <Button variant="ghost" onClick={onDone}>Not now</Button>
        <span className="text-xs text-muted-foreground">Charged only for versions written.</span>
      </div>
      {ticked.length > 0 && total.unavailable && <p role="alert" className="text-sm text-destructive-on-tint">The price could not be read, so nothing will be written. <button type="button" className="underline" onClick={total.retry}>Ask again</button></p>}
    </section>
  );
}
