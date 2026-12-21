"use client";

import { useMemo, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PriceButton } from "@/components/console";
import { useActionCost } from "@/components/dashboard/action-cost";
import { findPriceWords } from "../lib/find-price";
import { ApiError } from "@/lib/api";
import { recommendSourcesFromCompetitor } from "../api";
import { editKey, parseLines, toCreate, withEdits, type Candidate, type Edit } from "../lib/add-lines";
import { bulkAdd, outcomeWords, type BulkOutcome } from "../lib/bulk-add";
import { UNREADABLE_TYPES, frequencyWords } from "../lib/source-view";
import { OpmlParseError, parseOpml } from "../lib/parse-opml";
import type { CreateSourceInput, FetchFrequency, SourceType } from "../types";
import { kindWords, SourceIcon } from "./source-icon";
import { Segmented } from "./segmented";

const KINDS: SourceType[] = ["rss", "website", "newsletter", "podcast", "x_handle", "instagram_handle", "youtube_channel"];
const FREQUENCIES: { value: FetchFrequency; label: string }[] = [
  { value: "hourly", label: "Every hour" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "manual", label: "Only when I ask" },
];

type Banner = { kind: "progress"; done: number; total: number } | { kind: "outcome"; outcome: BulkOutcome; suggested: boolean } | { kind: "none_found" } | { kind: "error"; text: string } | { kind: "not_in_plan"; notAdded: string[] } | null;

/**
 * "Add a source": one box. Paste links or account names, one a line; Peakhour works out what each is and shows it before anything is added. The two rarer ways (a list from a
 * news reader, sources from a competitor) are folded below. Adding is free; finding sources from a competitor shows its price on the button.
 */
export function AddSourceBox({ inputRef, onSeeSuggested }: { inputRef: RefObject<HTMLTextAreaElement | null>; onSeeSuggested: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [imported, setImported] = useState<Candidate[]>([]);
  const [edits, setEdits] = useState<ReadonlyMap<string, Edit>>(new Map());
  const [changing, setChanging] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { pasted, bad } = useMemo(() => {
    const p = parseLines(text);
    return { pasted: p.candidates, bad: p.bad };
  }, [text]);
  const rows = useMemo(() => withEdits(pasted, imported, edits), [pasted, imported, edits]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["trusted-sources"] });

  /** Keep a person's changes only for addresses that are still in the box (pasted or imported): a line that leaves takes its changes with it, so pasting it again starts clean (a "Leave it out" is undone that way). */
  function keepEditsFor(candidates: Candidate[]) {
    const keys = new Set(candidates.map((c) => editKey(c.identifier)));
    // a Map, not an object: the keys come from pasted text, so they are never property names
    setEdits((prev) => {
      const next = new Map([...prev].filter(([k]) => keys.has(k)));
      return next.size === prev.size ? prev : next;
    });
  }
  function changeText(next: string) {
    setText(next);
    keepEditsFor([...parseLines(next).candidates, ...imported]);
  }
  const undecided = rows.filter((c) => c.ambiguous);

  function patchEdit(c: Candidate, e: Edit) {
    setEdits((prev) => new Map(prev).set(editKey(c.identifier), { ...prev.get(editKey(c.identifier)), ...e }));
  }

  async function run(inputs: CreateSourceInput[], suggested: boolean) {
    setAdding(true);
    setBanner({ kind: "progress", done: 0, total: inputs.length });
    try {
      const outcome = await bulkAdd(inputs, (done, total) => setBanner({ kind: "progress", done, total }));
      void refresh();
      setBanner(outcome.notInPlan ? { kind: "not_in_plan", notAdded: outcome.failed.map((f) => f.input.displayName) } : { kind: "outcome", outcome, suggested });
      return outcome;
    } finally {
      setAdding(false);
    }
  }

  async function addAll() {
    if (rows.length === 0 || adding) return;
    const outcome = await run(rows.map(toCreate), false);
    if (outcome.notInPlan) {
      // the plan changed part-way: what was added leaves the box, what was NOT added stays in it (and is named in the banner), so nothing the person pasted is lost
      const left = new Set(outcome.failed.map((f) => editKey(f.input.identifier)));
      const stays = (c: Candidate) => left.has(editKey(c.identifier));
      const keptText = text.split("\n").filter((line) => parseLines(line).candidates.some(stays)).join("\n");
      const keptImported = imported.filter(stays);
      setText(keptText);
      setImported(keptImported);
      keepEditsFor([...parseLines(keptText).candidates, ...keptImported]);
      setChanging(null);
      return;
    }
    // what was added leaves the box; what failed stays in the banner to be tried again
    if (outcome.added + outcome.already > 0) {
      setText("");
      setImported([]);
      setEdits(new Map());
      setChanging(null);
    }
  }

  async function retry(outcome: BulkOutcome, suggested: boolean) {
    if (adding) return;
    await run(outcome.failed.map((f) => f.input), suggested);
  }

  async function ingestFile(file: File) {
    try {
      const parsed = parseOpml(await file.text());
      if (parsed.length === 0) {
        setBanner({ kind: "error", text: "No feeds found in that file. Check that it is an .opml export from your news reader." });
        return;
      }
      const next = parsed.map((r) => ({ identifier: r.identifier, type: r.type, name: r.displayName, frequency: "daily" as const, fromFile: true }));
      setImported(next);
      keepEditsFor([...parseLines(text).candidates, ...next]);
      setBanner(null);
    } catch (err) {
      setBanner({ kind: "error", text: err instanceof OpmlParseError ? `${err.message}. Nothing was added.` : "Couldn't read that file. Nothing was added." });
    }
  }

  return (
    <section aria-labelledby="add-source-title" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <h2 id="add-source-title" className="font-display text-base font-semibold">Add a source</h2>
      <div className="grid gap-1.5">
        <Label htmlFor="add-source-text">Paste links or account names, one on each line</Label>
        <Textarea id="add-source-text" ref={inputRef} rows={4} value={text} onChange={(e) => changeText(e.target.value)} placeholder={"thespicepost.example/feed\n@keralakitchens"} className="font-mono text-sm" disabled={adding} aria-describedby="add-source-hint" />
        <p id="add-source-hint" className="text-xs text-muted-foreground">
          Websites, news feeds, newsletters, podcasts, X, Instagram and YouTube. Or{" "}
          <Link href="/dashboard/drive" className="underline underline-offset-2">pick a file from Drive</Link>.
        </p>
        {bad.length > 0 ? (
          <p role="status" className="text-xs text-destructive">
            {bad.length === 1 ? `“${bad[0]!.line}” isn't a link or an account name, so it will be skipped.` : `${bad.length} lines aren't links or account names, so they will be skipped. First: “${bad[0]!.line}”.`}
          </p>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <ul className="divide-y rounded-md border" aria-label="Sources ready to add">
          {rows.map((c) => (
            <li key={editKey(c.identifier)}>
              <div className="flex items-center gap-3 px-3 py-2">
                <SourceIcon type={c.type} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{c.name}</p>
                  <p className="truncate text-xs text-muted-foreground" title={c.identifier}>
                    {c.ambiguous ? "X or Instagram?" : `${kindWords(c.type)} · ${UNREADABLE_TYPES.has(c.type) ? "Peakhour can't read these yet" : frequencyWords(c.frequency)}`}
                  </p>
                </div>
                <Button size="sm" variant="ghost" aria-label={`Change ${c.name}`} aria-expanded={changing === editKey(c.identifier)} disabled={adding} onClick={() => setChanging(changing === editKey(c.identifier) ? null : editKey(c.identifier))}>
                  Change
                </Button>
              </div>
              {c.ambiguous ? (
                <div className="border-t bg-muted/30 px-3 py-2">
                  <Segmented label={`Is ${c.identifier} on X or Instagram?`} value={"" as SourceType} onChange={(v) => patchEdit(c, { type: v })} options={[{ value: "x_handle", label: "X" }, { value: "instagram_handle", label: "Instagram" }]} disabled={adding} />
                </div>
              ) : null}
              {changing === editKey(c.identifier) ? (
                <div className="flex flex-col gap-2 border-t bg-muted/30 px-3 py-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor={`add-name-${editKey(c.identifier)}`}>Name</Label>
                    <Input id={`add-name-${editKey(c.identifier)}`} value={c.name} maxLength={256} onChange={(e) => patchEdit(c, { name: e.target.value })} />
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-sm font-medium">What it is</span>
                    {/* an @name nobody has placed yet shows NO kind chosen, and only the two it can be */}
                    <Segmented
                      label="What it is"
                      value={c.ambiguous ? ("" as SourceType) : c.type}
                      onChange={(v) => patchEdit(c, { type: v })}
                      options={(c.ambiguous ? (["x_handle", "instagram_handle"] as SourceType[]) : KINDS).map((k) => ({ value: k, label: kindWords(k) }))}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-sm font-medium">How often to read it</span>
                    <Segmented label="How often to read it" value={c.frequency} onChange={(v) => patchEdit(c, { frequency: v })} options={FREQUENCIES} />
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setChanging(null)}>Done</Button>
                    <Button size="sm" variant="ghost" onClick={() => { patchEdit(c, { leaveOut: true }); setChanging(null); }}>Leave it out</Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <PriceButton price={0} disabled={rows.length === 0 || adding || undecided.length > 0} onClick={() => void addAll()}>
        {adding ? "Adding…" : rows.length === 0 ? "Add" : `Add ${rows.length} ${rows.length === 1 ? "source" : "sources"}`}
      </PriceButton>
      {undecided.length > 0 ? (
        <p role="status" className="text-xs text-muted-foreground">
          Choose X or Instagram for {undecided.length === 1 ? undecided[0]!.identifier : `${undecided.length} accounts`} before adding.
        </p>
      ) : null}

      <BannerView banner={banner} onRetry={(o, s) => void retry(o, s)} onSeeSuggested={onSeeSuggested} />

      <details className="rounded-md border px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">Bring a list from a news reader</summary>
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">Using Feedly, Inoreader or NetNewsWire? Export your list there (the file ends in .opml) and choose it here. You see every one before it is added.</p>
          <input
            ref={fileRef}
            type="file"
            accept=".opml,.xml,text/xml,application/xml"
            className="sr-only"
            aria-label="Choose an .opml file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void ingestFile(f);
            }}
          />
          <Button size="sm" variant="outline" className="w-fit" disabled={adding} onClick={() => fileRef.current?.click()}>Choose file</Button>
        </div>
      </details>

      <FindFromCompetitor disabled={adding} run={run} setBanner={setBanner} />
    </section>
  );
}

function FindFromCompetitor({ disabled, run, setBanner }: { disabled: boolean; run: (inputs: CreateSourceInput[], suggested: boolean) => Promise<BulkOutcome>; setBanner: (b: Banner) => void }) {
  const [url, setUrl] = useState("");
  const [finding, setFinding] = useState(false);
  const cost = useActionCost("findSources");
  const price = findPriceWords(cost);
  const [asking, setAsking] = useState(false);

  /** The first press only opens the confirm; Confirm runs it (it spends Peaks). */
  function ask(e: React.FormEvent) {
    e.preventDefault();
    if (url.trim() && !finding && !disabled) setAsking(true);
  }

  async function find() {
    const site = url.trim();
    if (!site || finding || disabled) return;
    setAsking(false);
    setFinding(true);
    setBanner(null);
    try {
      const res = await recommendSourcesFromCompetitor(site);
      if (res.recommendations.length === 0) {
        setBanner({ kind: "none_found" });
        return;
      }
      await run(
        res.recommendations.map((r) => ({ type: r.type, identifier: r.identifier, displayName: r.displayName, fetchFrequency: r.fetchFrequency, as: "suggested" as const, suggestedReason: r.reason, trustScore: r.confidence })),
        true,
      );
      setUrl("");
    } catch (err) {
      setBanner(err instanceof ApiError && err.status === 402 ? { kind: "not_in_plan", notAdded: [] } : { kind: "error", text: `${err instanceof ApiError ? err.message : "Couldn't look at that website."} Nothing was added.` });
    } finally {
      setFinding(false);
    }
  }

  return (
    <details className="rounded-md border px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Find sources from a competitor</summary>
      <form className="mt-2 flex flex-col gap-2" onSubmit={ask}>
        <div className="grid gap-1.5">
          <Label htmlFor="competitor-site">Their website</Label>
          <Input id="competitor-site" value={url} onChange={(e) => { setUrl(e.target.value); setAsking(false); }} placeholder="https://" autoComplete="off" inputMode="url" disabled={finding || disabled} />
        </div>
        <p className="text-sm text-muted-foreground">Peakhour looks at what they do and suggests sources that suit your business. They wait under Suggested until you add them.</p>
        <Button size="sm" type="submit" className="w-fit" disabled={!url.trim() || finding || disabled}>
          {finding ? (
            <>
              <Loader2 aria-hidden className="size-3.5 animate-spin" /> Looking…
            </>
          ) : (
            <>
              Find sources{price ? <span className="font-normal opacity-75"> · {price}</span> : null}
            </>
          )}
        </Button>
        {asking ? (
          <div role="group" aria-label="Confirm finding sources" className="flex flex-col gap-2 rounded-md border bg-muted/30 px-3 py-2">
            <p className="text-sm font-medium">
              Find sources from {url.trim()}
              {price ? ` · ${price}` : ""}
            </p>
            {price ? null : <p className="text-sm text-muted-foreground">The price is on your Peaks page.</p>}
            <div className="flex gap-2">
              <Button size="sm" type="button" disabled={disabled || finding} onClick={() => void find()}>Confirm</Button>
              <Button size="sm" type="button" variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
            </div>
          </div>
        ) : null}
      </form>
    </details>
  );
}

function BannerView({ banner, onRetry, onSeeSuggested }: { banner: Banner; onRetry: (o: BulkOutcome, suggested: boolean) => void; onSeeSuggested: () => void }) {
  if (!banner) return null;
  const box = "rounded-md border bg-muted/40 px-3 py-2 text-sm";
  if (banner.kind === "progress") {
    return (
      <p role="status" className={box}>
        <b>Adding {banner.done} of {banner.total}…</b> Keep this page open until it finishes.
      </p>
    );
  }
  if (banner.kind === "none_found") {
    return (
      <div role="status" className={box}>
        <b>No good matches for that website.</b> Try a competitor closer to what you sell.
      </div>
    );
  }
  if (banner.kind === "error") {
    return (
      <p role="alert" className="rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive-on-tint">
        {banner.text}
      </p>
    );
  }
  if (banner.kind === "not_in_plan") {
    return (
      <p role="alert" className="rounded-md border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive-on-tint">
        Adding your own sources is no longer in your subscription. Reload the page to see your options. Anything added before this is kept.
        {banner.notAdded.length > 0 ? ` Not added: ${banner.notAdded.slice(0, 3).join(", ")}${banner.notAdded.length > 3 ? ` and ${banner.notAdded.length - 3} more` : ""}.` : ""}
      </p>
    );
  }
  const words = outcomeWords(banner.outcome);
  const failed = banner.outcome.failed.length;
  return (
    <div role="status" className={`${box} flex flex-wrap items-center gap-2`}>
      <span>
        <b>{words.lead}</b> {words.rest}
        {failed === 0 && banner.suggested && banner.outcome.added > 0 ? " They wait under Suggested until you add them." : ""}
      </span>
      {failed > 0 ? (
        <Button size="sm" variant="outline" onClick={() => onRetry(banner.outcome, banner.suggested)}>
          {failed === 1 ? "Try that one again" : "Try those again"}
        </Button>
      ) : null}
      {banner.suggested && banner.outcome.added > 0 ? (
        <Button size="sm" variant="ghost" onClick={onSeeSuggested}>See them under Suggested</Button>
      ) : null}
    </div>
  );
}
