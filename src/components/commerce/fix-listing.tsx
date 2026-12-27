"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useListingApply, useListingDraft, useListingQuote, useListingUndo, type ListingDraftItem, type ListingParts } from "@/hooks/use-commerce-console";
import { refusalSentence } from "@/lib/api/commerce-console";
import { useOrgRole } from "@/hooks/use-autonomy-page";
import { mayAct, ROLE_REASON } from "@/lib/autonomy";

/**
 * Fix listing for one product: quote (the price, read from the api, never typed here) -> drafts the merchant can edit -> apply -> undo.
 * Nothing is written to the store until Apply, and Apply shows what was written and offers Undo for that batch.
 */
const FIELD_LABEL: Record<ListingDraftItem["field"], string> = {
  seo_title: "Search title",
  seo_description: "Search description",
  description: "Description",
  image_alt: "Photo text",
  category: "Category",
};

/** What the `?fix=` address names, in the heading the person lands on. */
const FIX_HEADING = { details: "Fix description with AI", seo: "Fix search description with AI" } as const;
export type FixIntent = keyof typeof FIX_HEADING;

/** ★What each button writes, and says it writes: "Fix description" asks for the details (description, photo text, category) and not the search text; "Fix search description" asks for the search text only; the plain panel asks for both. */
const PARTS: Record<FixIntent | "all", ListingParts> = { details: ["details"], seo: ["seo"], all: ["seo", "details"] };
const WRITES: Record<FixIntent | "all", string> = {
  details: "Peakhour writes a new description, photo text and category for you to read and approve.",
  seo: "Peakhour writes a new search title and search description for you to read and approve.",
  all: "Peakhour writes a new title, description and photo text for you to read and approve.",
};
/** The category is a choice from the store's own list, shown by its readable name. Its id (`gid://shopify/TaxonomyCategory/..`) is what Apply sends, never what a person reads. */
const categoryName = (it: ListingDraftItem): string => it.label?.trim() ?? "";
/** ★A category is kept only with a name the person can read: what is not shown is not written (an id alone is never put in front of them, and never applied unseen). */
const readable = (it: ListingDraftItem): boolean => it.field !== "category" || categoryName(it) !== "";
/**
 * ★The boxes Peakhour asks the owner to fill (owner retest 2026-12-24: "ask me to fill these details in blanks, then write the description, or let me go to the product to fix it"). Peakhour
 * writes only from what it is told and invents nothing, so a product with only a name and tags needs these first. Every box is optional; one is enough. Mirrors the api's OWNER_FACT_ASK.
 */
const FACT_FIELDS = [
  { id: "material", label: "Material or ingredients", hint: "For example solid teak, cotton, stainless steel" },
  { id: "size", label: "Size or quantity", hint: "For example 120 cm wide, 40 cm deep, 80 cm high" },
  { id: "colour", label: "Colour or finish", hint: "For example natural oak, matt black" },
  { id: "features", label: "Features and what is included", hint: "For example two drawers, one shelf, ships flat-packed" },
  { id: "care", label: "Care or use", hint: "For example wipe with a damp cloth" },
] as const;
type Facts = Record<string, string>;
/** What the person typed, trimmed, with the empty boxes left out. */
const filledFacts = (f: Facts): Facts => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()] as const).filter(([, v]) => v !== ""));

function FactsForm({ facts, onChange, ids, idPrefix }: { facts: Facts; onChange: (next: Facts) => void; ids?: readonly string[]; idPrefix: string }) {
  const shown = FACT_FIELDS.filter((f) => !ids || ids.length === 0 || ids.includes(f.id));
  return (
    <div className="flex flex-col gap-2" data-slot="listing-facts">
      {shown.map((f) => (
        <div key={f.id} className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-${f.id}`} className="text-sm font-medium">{f.label}</label>
          <Input id={`${idPrefix}-${f.id}`} value={facts[f.id] ?? ""} maxLength={300} placeholder={f.hint} onChange={(e) => onChange({ ...facts, [f.id]: e.target.value })} />
        </div>
      ))}
    </div>
  );
}

/** The api's reasons for what it left out, trimmed, each once, at most five. */
const reasons = (gaps: readonly string[]): string[] => [...new Set(gaps.map((g) => g.trim()).filter(Boolean))].slice(0, 5);

/**
 * `intent` (from `?fix=details|seo`, the link an Ask answer's button opens): the panel asks for the price at once and scrolls into view, so the person lands on
 * the price and a "Write it" button. It reads a price and nothing else: writing, and the Peaks it costs, wait for the person's own press, as always.
 */
export function FixListing({ productId, intent, onIntentUsed, thinDescription }: { productId: string; intent?: FixIntent | null; onIntentUsed?: () => void; thinDescription?: boolean }) {
  const uid = useId();
  const [facts, setFacts] = useState<Facts>({});
  // The boxes the api asked for after a draft that could not write the description; empty = not asked.
  const [needs, setNeeds] = useState<string[]>([]);
  // ★Latched: the page clears `?fix=` as soon as the intent is used, so `intent` is null again a moment after landing. The panel keeps the button it was opened by (for this
  // product), or "Write it" would draft other parts than the ones priced, and the words would change under the person. Cleared by Discard/Done.
  const [latched, setLatched] = useState<{ productId: string; intent: FixIntent } | null>(null);
  const mode: FixIntent | null = intent ?? (latched && latched.productId === productId ? latched.intent : null);
  const parts = PARTS[mode ?? "all"];
  const root = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const quote = useListingQuote();
  const draft = useListingDraft();
  const apply = useListingApply();
  const undo = useListingUndo();
  const mayWrite = mayAct(useOrgRole(), "admin");
  const [items, setItems] = useState<ListingDraftItem[] | null>(null);
  // ★Why the api left something out (it names the reason in plain words: "the product has only a name, type and tags, add the material and size"). Never dropped: an empty draft with
  // reasons is "I could not write this yet, and here is what to add", not "nothing to fix" (owner retest 2026-12-23, Kaya Studio Console Table).
  const [gaps, setGaps] = useState<string[]>([]);
  // The draft could not run at all (the api's "failed"), as against "ran and needs more facts": the way forward is the same press again.
  const [failed, setFailed] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  // Once per landing: the address's `?fix=` is consumed (the page clears it), so a later click on the same button lands again.
  useEffect(() => {
    if (!intent) {
      asked.current = false;
      return;
    }
    if (asked.current) return;
    asked.current = true;
    setLatched({ productId, intent });
    quote.mutate({ ref: productId, parts: PARTS[intent] });
    root.current?.scrollIntoView?.({ block: "nearest" });
    onIntentUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per landing
  }, [intent, productId]);

  const typed = filledFacts(facts);
  // `keep`: text the person already edited here survives a retry of the part that failed.
  const runDraft = (keep: ListingDraftItem[] = []) =>
    draft.mutate({ ref: productId, parts, ...(Object.keys(typed).length > 0 ? { facts: typed } : {}) }, { onSuccess: (d) => { setItems(d.flatMap((x) => x.items ?? []).filter(readable).map((x) => keep.find((k) => k.field === x.field && k.imageId === x.imageId) ?? x)); setGaps(reasons(d.flatMap((x) => x.gaps ?? []))); setNeeds(d.flatMap((x) => x.needs ?? []).map((n) => n.id)); setFailed(d.some((x) => x.status === "failed" || x.partFailed === true)); } });

  const reset = () => {
    setNeeds([]);
    setFailed(false);
    setLatched(null);
    setItems(null);
    setGaps([]);
    setBatchId(null);
    setNote(null);
    quote.reset();
  };

  if (batchId) {
    return (
      <div className="flex flex-col gap-2 rounded-md border p-3 text-sm" role="status">
        <p>{note ?? "The new text is live on your store."}</p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={undo.isPending}
            onClick={() => undo.mutate(batchId, { onSuccess: () => { setNote("Put back the way it was."); setBatchId(null); setItems(null); }, onError: (e) => setNote(refusalSentence(e, "We could not undo that. Nothing else was changed.")) })}
          >
            Undo
          </Button>
          <Button size="sm" variant="ghost" onClick={reset}>Done</Button>
        </div>
        {undo.isError && note && <p className="text-micro text-destructive">{note}</p>}
      </div>
    );
  }

  if (items) {
    return (
      <div className="flex flex-col gap-2 rounded-md border p-3">
        <p className="text-sm font-medium">{items.length === 0 && gaps.length > 0 ? (failed ? "Nothing was written" : "Peakhour could not write this yet") : "Review the new text"}</p>
        {items.length === 0 ? (
          gaps.length > 0 ? (
            <div className="flex flex-col gap-2 text-sm" data-slot="listing-gaps">
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {gaps.map((g) => <li key={g}>{g}</li>)}
              </ul>
              <p className="text-micro text-muted-foreground">{failed && Object.keys(typed).length > 0 ? "You were not charged. What you typed is kept." : "Nothing was written and you were not charged."}</p>
              {failed && (
                <div>
                  {/* ★A failed run is not a dead end: the only button used to be a disabled "Apply" (owner retest 2026-12-24). Same parts, same facts, same price. */}
                  <Button size="sm" variant="outline" disabled={!mayWrite || draft.isPending} onClick={() => runDraft()}>
                    {draft.isPending ? "Writing…" : `Try again${typeof quote.data?.peaks === "number" ? ` · up to ${quote.data.peaks} Peaks` : ""}`}
                  </Button>
                  {draft.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(draft.error, "We could not write the new text just now. You were not charged.")}</p>}
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing to fix on this listing right now.</p>
          )
        ) : (
          items.map((it, i) => it.field === "category" ? (
            <div key={`${it.field}-${i}`} className="flex flex-col gap-1 text-sm" data-slot="listing-category">
              <span className="font-medium">{FIELD_LABEL.category}</span>
              <span className="rounded-md bg-muted px-2 py-1" data-slot="listing-category-name">{categoryName(it)}</span>
              {it.note && <span className="text-micro text-muted-foreground">{it.note}</span>}
            </div>
          ) : (
            <div key={`${it.field}-${it.imageId ?? i}`} className="flex flex-col gap-1 text-sm">
              <label htmlFor={`${uid}-${i}`} className="font-medium">{FIELD_LABEL[it.field]}{it.label ? ` · ${it.label}` : ""}</label>
              {it.current !== undefined && (
                <span id={`${uid}-now-${i}`} className="line-clamp-3 rounded-md bg-muted px-2 py-1 text-micro text-muted-foreground" data-slot="listing-now">
                  <b className="font-semibold">Now:</b> {it.current && it.current.trim() ? it.current : "Empty"}
                </span>
              )}
              <Textarea
                id={`${uid}-${i}`}
                aria-describedby={it.current !== undefined ? `${uid}-now-${i}` : undefined}
                value={it.value}
                rows={it.field === "description" ? 6 : 2}
                onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
              />
              {it.note && <span className="text-micro text-muted-foreground">{it.note}</span>}
            </div>
          ))
        )}
        {items.length > 0 && gaps.length > 0 && (
          <div className="text-micro text-muted-foreground" data-slot="listing-left-out">
            <p className="font-medium">Left out</p>
            <ul className="list-disc space-y-0.5 pl-5">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            {failed && (
              <Button className="mt-1.5" size="sm" variant="outline" disabled={!mayWrite || draft.isPending} onClick={() => runDraft(items)}>
                {draft.isPending ? "Writing…" : `Try the missing part again${typeof quote.data?.peaks === "number" ? ` · up to ${quote.data.peaks} Peaks` : ""}`}
              </Button>
            )}
            {failed && draft.isError && <p role="alert" className="text-destructive">{refusalSentence(draft.error, "We could not write the new text just now. You were not charged.")}</p>}
          </div>
        )}
        {needs.length > 0 && (
          <div className="flex flex-col gap-2" data-slot="listing-needs">
            <FactsForm facts={facts} onChange={setFacts} ids={needs} idPrefix={`${uid}-need`} />
            <div className="flex flex-wrap items-center gap-2">
              {/* ★A priced press shows its price: new facts are a new draft, and it can be charged. */}
              <Button size="sm" variant="outline" disabled={!mayWrite || draft.isPending || Object.keys(typed).length === 0} onClick={() => runDraft(items)}>
                {draft.isPending ? "Writing…" : `Write it with these${typeof quote.data?.peaks === "number" ? ` · up to ${quote.data.peaks} Peaks` : ""}`}
              </Button>
            </div>
            {draft.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(draft.error, "We could not write the new text just now. You were not charged.")}</p>}
          </div>
        )}
        {apply.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(apply.error, "We could not write that to your store. Nothing was changed.")}</p>}
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={!mayWrite || items.length === 0 || apply.isPending}
            title={mayWrite ? undefined : ROLE_REASON.admin}
            onClick={() =>
              apply.mutate(
                { ref: productId, items },
                {
                  onSuccess: (r) => {
                    const failed = r.results.filter((x) => x.status && x.status !== "applied").length;
                    setNote(failed > 0 ? `${r.results.length - failed} of ${r.results.length} changes went live; ${failed} did not.` : "The new text is live on your store.");
                    setBatchId(r.batchId);
                  },
                },
              )
            }
          >
            {apply.isPending ? "Applying…" : "Apply to my store"}
          </Button>
          <Button size="sm" variant="ghost" onClick={reset}>Discard</Button>
        </div>
        {!mayWrite && <p className="text-micro text-muted-foreground">{ROLE_REASON.admin}</p>}
      </div>
    );
  }

  const peaks = quote.data?.peaks;
  return (
    <div ref={root} data-intent={mode ?? undefined} className="flex flex-col gap-2 rounded-md border p-3 text-sm">
      <p className="font-medium">{mode ? FIX_HEADING[mode] : "Fix listing"}</p>
      <p className="text-micro text-muted-foreground">{WRITES[mode ?? "all"]} Nothing changes on your store until you apply it.</p>
      {mode !== "seo" && thinDescription && (
        <div className="flex flex-col gap-1.5" data-slot="listing-facts-ask">
          <p className="text-sm font-medium">Tell Peakhour about this product</p>
          <p className="text-micro text-muted-foreground">Peakhour writes only from facts it is given and adds none of its own. Fill in what you know; one box is enough.</p>
          <FactsForm facts={facts} onChange={setFacts} idPrefix={`${uid}-ask`} />
        </div>
      )}
      {quote.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(quote.error, "We could not price this just now.")}</p>}
      {draft.isError && <p role="alert" className="text-micro text-destructive">{refusalSentence(draft.error, "We could not write the new text just now. You were not charged.")}</p>}
      {typeof peaks === "number" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>{peaks === 0 ? "Nothing to write for this product." : `${quote.data?.upTo ? "Up to " : ""}${peaks} Peaks`}</span>
          <Button size="sm" disabled={!mayWrite || peaks === 0 || draft.isPending} title={mayWrite ? undefined : ROLE_REASON.admin} onClick={() => runDraft()}>
            {draft.isPending ? "Writing…" : "Write it"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => quote.reset()}>Cancel</Button>
          {!mayWrite && <span className="w-full text-micro text-muted-foreground">{ROLE_REASON.admin}</span>}
        </div>
      ) : (
        <div>
          <Button size="sm" variant="outline" disabled={quote.isPending} onClick={() => quote.mutate({ ref: productId, parts })}>{quote.isPending ? "Pricing…" : "See the price"}</Button>
        </div>
      )}
    </div>
  );
}
