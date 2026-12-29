import { useId, useRef } from "react";
import Link from "next/link";
import { ImageOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "@/components/dashboard/query-error";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { MediaImage } from "@/components/shared/media-image";
import { ComingSoon } from "@/components/studio/coming-soon";
import { PriceButton } from "@/components/console/price-button";
import { priceLabel } from "@/components/console/price";
import { PeaksText } from "@/components/peaks/peaks-text";
import { ceilToFive } from "@/lib/studio-shortlist";
import { roundToFive } from "@/lib/studio-peaks";
import { QuoteBlock, useStudioNoPlan, type QuoteBlockState } from "@/components/studio/studio-quote";
import { RefusalNote } from "@/components/studio/refusal-note";
import type { PostFormat } from "@/lib/api/creative";
import type { BriefUse, PreviewCount } from "@/lib/api/creative-studio";
import { countChoices, LINE_MAX, SCENE_MAX, STUDIO_LANGUAGES, STUDIO_PATHS, type PlanBlock, type StudioRefusal } from "@/lib/studio-flow";
import { STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { channelLabel } from "@/lib/studio-publish";
import { cn } from "@/lib/utils";

const B = STUDIO_COPY.brief;

export interface BriefProduct {
  id: string;
  title: string;
  photoUrl?: string;
  hasPhoto: boolean;
  smallPhoto?: boolean;
}

/** Start from scratch (a picture with no product): where it will be used, and the Drive photo it takes its look from. Absent: neither is offered. */
export interface BriefScratch {
  use: BriefUse | null;
  onUse: (v: BriefUse) => void;
  reference: { name?: string; url?: string } | null;
  /** The Drive picker, drawn by the caller (one media picker). */
  pickReference: (label: string) => React.ReactNode;
  onClearReference: () => void;
  /** The api's plain words when it would not take the reference (a type, a size, or no model that takes a picture is on yet). The reference is left off the plan. */
  referenceNote?: string | null;
  /** `capabilities.reference` from the api. The Drive picker is offered only while it is on; while it is off the screen says so, while it is still being read it says nothing yet. */
  referenceState: "on" | "coming_soon" | "unknown";
}

export interface BriefViewProps {
  /** What already shapes the pictures: the lines Studio learned and the Brand Kit's rules. A count that is unknown (still reading, or failed) or none is left out. */
  alsoUsing?: { taste: number | null; rules: number | null };
  /** Start from scratch: shown while the plan is a picture with no product. */
  scratch?: BriefScratch;
  /** loading: the idea or the plan is still being read. */
  status: "loading" | "ready";
  /** The idea in the link has passed (it is not in today's list). */
  ideaGone?: boolean;
  /** The saved plan or the ideas could not be read: "gone" (the plan is not there) or "error" (try again). Never an endless skeleton. */
  loadError?: "gone" | "error";
  /** What is being made. Words only has no photos, no shape of picture and no people setting, and is priced as one task. */
  kind: "image" | "words";
  products: BriefProduct[];
  line: string;
  /** Picture only: what the picture should show. */
  scene: string;
  linePlaceholder: string;
  language: string;
  format: PostFormat;
  count: PreviewCount;
  noAiPeople: boolean;
  /** Words only: the platform the words are written for (a channel key), or null while none is chosen. */
  platform: string | null;
  /** The platforms the business can write for: its connected channels. `loading` and `failed` are said, never an empty list. */
  platforms: { state: "loading" | "ready" | "failed"; choices: Array<{ key: string; label: string }> };
  onRetryPlatforms: () => void;
  proTools: boolean;
  /** Is making previews switched on? false = the designed coming-soon card replaces the price and the button. */
  previews: "on" | "coming_soon" | "unknown";
  block: PlanBlock | null;
  /** The coming-soon card is because a plan with no product was refused as not released (the whole-picture step is off): it says so and points to a product. */
  wholePictureSoon?: boolean;
  quote: { state: QuoteBlockState; peaks?: number; units?: number; free?: boolean; onRetry: () => void };
  left: number | null;
  canMake: boolean;
  /** The plan is being saved, or has changes the api has not seen: the button waits. */
  saving: boolean;
  saveFailed: boolean;
  /** "Save this plan" was pressed and worked. */
  planSaved: boolean;
  starting: boolean;
  refusal?: StudioRefusal;
  makeInstead?: { label: string; onPress: () => void };
  brandNudge: boolean;
  /** Inside the Make page's detail pane: the price bar sits in the flow instead of fixed to the screen. */
  embedded?: boolean;
  onLine: (v: string) => void;
  onScene: (v: string) => void;
  onLanguage: (v: string) => void;
  onFormat: (v: PostFormat) => void;
  onCount: (v: PreviewCount) => void;
  /** What each number of previews costs ("up to", in Peaks; 0 is free), from the same quote as the Make button. A count that is missing has not been read. */
  countPrices?: Partial<Record<PreviewCount, number>>;
  onKind: (v: "image" | "words") => void;
  onNoAiPeople: (v: boolean) => void;
  onPlatform: (v: string | null) => void;
  onChangeProducts: () => void;
  onRemoveProduct: (id: string) => void;
  /** Renders the "Add a photo" control for a product (the Drive picker); a slot so this view stays free of it. */
  addPhoto: (productId: string, title: string) => React.ReactNode;
  onMake: () => void;
  onSave: () => void;
  onRetry: () => void;
  onRequote: () => void;
  onRetryLoad: () => void;
  onRetrySave: () => void;
}

const FORMATS: PostFormat[] = ["feed", "story", "reel"];
const USES: BriefUse[] = ["drive", "post", "ad"];

/** "Where will you use it?" (one choice, saved with the plan) and "Add a reference" (a Drive photo, optional). */
function ScratchFields({ uid, s, hasProducts }: { uid: string; s: BriefScratch; hasProducts: boolean }) {
  const C = B.scratch;
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  // The standard radio pattern (as Make's start choice): an arrow moves the focus AND picks; the tab stop is the picked one (the first while none is).
  const move = (from: number, step: number) => {
    const to = (from + step + USES.length) % USES.length;
    refs.current[to]?.focus();
    s.onUse(USES[to]!);
  };
  return (
    <div className="space-y-4" data-slot="studio-brief-scratch">
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">{C.useLabel}</legend>
        <div role="radiogroup" aria-label={C.useLabel} className="flex flex-wrap gap-2">
          {USES.map((u, i) => (
            <button
              key={u}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={s.use === u}
              tabIndex={s.use === u || (s.use === null && i === 0) ? 0 : -1}
              onClick={() => s.onUse(u)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i, 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i, -1);
                }
              }}
              className={cn("min-h-11 rounded-full border px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", s.use === u ? "border-primary bg-primary/10 font-medium" : "bg-background hover:bg-accent")}
            >
              {C.use[u]}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {s.use ? C.useHint[s.use] : null}
        </p>
      </fieldset>
      {!hasProducts && (
      <section aria-labelledby={`${uid}-reference-label`} className="space-y-1.5">
        <h2 id={`${uid}-reference-label`} className="text-sm font-medium">
          {C.referenceLabel}
          <span className="ms-2 text-xs font-normal text-muted-foreground">{C.referenceOptional}</span>
        </h2>
        {s.reference ? (
          <div className="flex items-center gap-3 rounded-lg border bg-card p-2">
            <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
              {s.reference.url ? <MediaImage src={s.reference.url} alt="" width={56} height={56} className="size-full object-cover" /> : <ImageOff aria-hidden="true" className="size-5 text-muted-foreground" />}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm">{s.reference.name ?? "Your reference photo"}</span>
            {s.referenceState === "on" && s.pickReference(C.referenceChange)}
            <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" onClick={s.onClearReference}>
              {C.referenceRemove}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {s.referenceState === "on" ? s.pickReference(C.referenceChoose) : null}
            {s.referenceState !== "unknown" && <span className="text-sm text-muted-foreground">{s.referenceState === "on" ? C.referenceNone : C.referenceSoon}</span>}
          </div>
        )}
        {s.referenceNote && (
          <p role="status" className="text-sm text-foreground" data-slot="studio-reference-note">
            {s.referenceNote}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{C.referenceHint}</p>
      </section>
      )}
    </div>
  );
}

function LanguageField({ uid, value, onChange }: { uid: string; value: string; onChange: (v: string) => void }) {
  const known = STUDIO_LANGUAGES.some((l) => l.code === value);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`${uid}-language`}>{B.language.label}</Label>
      <select
        id={`${uid}-language`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {!known && <option value={value}>{value}</option>}
        {STUDIO_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Words only: the platform is chosen BEFORE the words are written, so they are written to its limits. "Not sure yet" is the default and writes for Facebook and
 * Instagram; the other choices are the channels the business has connected (a platform the plan already holds stays on the list while it is not connected).
 */
function PlatformField({ uid, value, platforms, onChange, onRetry }: { uid: string; value: string | null; platforms: BriefViewProps["platforms"]; onChange: (v: string | null) => void; onRetry: () => void }) {
  const P = B.wordsPlan.platform;
  const choices = value && !platforms.choices.some((c) => c.key === value) ? [{ key: value, label: channelLabel(value) }, ...platforms.choices] : platforms.choices;
  return (
    <section aria-labelledby={`${uid}-platform-label`} className="space-y-1.5" data-slot="studio-brief-platform">
      <h2 id={`${uid}-platform-label`} className="text-sm font-medium">
        {P.label}
      </h2>
      {platforms.state === "loading" && <p className="text-sm text-muted-foreground">{P.loading}</p>}
      {platforms.state === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <p>{P.failed}</p>
          <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" onClick={onRetry}>
            {STUDIO_COPY.quote.retry}
          </Button>
        </div>
      )}
      {platforms.state === "ready" && choices.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {P.connectNone}{" "}
          <Link href="/dashboard/integrations" className="underline underline-offset-2">
            {P.connect}
          </Link>
        </p>
      )}
      <div role="radiogroup" aria-labelledby={`${uid}-platform-label`} className="grid grid-cols-2 gap-2">
        {[{ key: null, label: P.none }, ...choices].map((c) => (
          <button
            key={c.key ?? "none"}
            type="button"
            role="radio"
            aria-checked={value === c.key}
            onClick={() => onChange(c.key)}
            className={cn(
              "min-h-11 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === c.key ? "border-primary bg-primary/10 font-medium" : "bg-background",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{value === null ? `${P.noneHint} ${P.hint}` : P.hint}</p>
    </section>
  );
}

function CountField({ uid, value, onChange, words = false, prices }: { uid: string; value: PreviewCount; onChange: (v: PreviewCount) => void; words?: boolean; prices?: BriefViewProps["countPrices"] }) {
  const choices = countChoices(value, words);
  // As the Make button: no figure for a business with no plan (the quote line says why), and none for words (one price whatever the count).
  const noPlan = useStudioNoPlan();
  return (
    <div className="space-y-1.5">
      <p id={`${uid}-count-label`} className="text-sm font-medium">
        {words ? B.wordsPlan.countLabel : B.options.count}
      </p>
      <div role="radiogroup" aria-labelledby={`${uid}-count-label`} className="flex gap-2">
        {choices.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            onClick={() => onChange(k)}
            className={cn(
              "min-h-11 flex-1 rounded-md border px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === k ? "border-primary bg-primary/10 font-medium" : "bg-background",
            )}
          >
            {words ? (
              B.wordsPlan.countOption(k)
            ) : (
              <CountTab count={k} price={noPlan ? undefined : prices?.[k]} />
            )}
          </button>
        ))}
      </div>
      {!words && <p className="text-xs text-muted-foreground">{B.options.countHint}</p>}
    </div>
  );
}

/** "4" over "up to 240 Peaks" (design approved 2026-12-29). A price that has not been read leaves the number alone: never a 0. */
function CountTab({ count, price }: { count: PreviewCount; price: number | undefined }) {
  const label = price === undefined ? "" : price === 0 ? STUDIO_COPY.quote.free.toLowerCase() : priceLabel({ upTo: price });
  return (
    <span className="flex flex-col items-center gap-0.5">
      <span className="font-semibold">
        {count}
        <span className="sr-only"> previews</span>
      </span>
      {label && (
        <>
          {" "}
          <span className="text-xs font-normal text-muted-foreground" data-slot="count-price">
            <PeaksText>{label}</PeaksText>
          </span>
        </>
      )}
    </span>
  );
}

/**
 * The plan (UX spec S3), drawn from what it is told so every state can be rendered and tested: loading, an idea that has passed, the plan
 * with its rows, a product with no photo (the button stays off and says why), a small photo, a quote (loading, the price, unavailable),
 * the Peaks refusal, a viewer, and the designed coming-soon card that replaces the price and the button while previews are not available.
 */
export function BriefView(p: BriefViewProps) {
  // Every id carries this prefix: two briefs on one page (Make keeps one hidden) never share an id.
  const uid = useId();
  if (p.status === "loading") {
    return (
      <div aria-busy="true" aria-label={B.loading} className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-lg" />
        ))}
      </div>
    );
  }
  if (p.loadError === "error") return <QueryError what={B.error.what} onRetry={p.onRetryLoad} />;
  if (p.loadError === "gone") {
    return (
      <ComingSoonFreeCard
        title={B.planGone.title}
        description={B.planGone.description}
        actions={
          <>
            <Button asChild className="h-11">
              <Link href={STUDIO_ROUTES.new}>{STUDIO_COPY.ideas.startFromScratch}</Link>
            </Button>
            <Button asChild variant="outline" className="h-11">
              <Link href={STUDIO_ROUTES.home}>{B.back}</Link>
            </Button>
          </>
        }
      />
    );
  }
  if (p.ideaGone) {
    return (
      <ComingSoonFreeCard
        title={B.ideaGone.title}
        description={B.ideaGone.description}
        actions={
          <>
            <Button asChild className="h-11">
              <Link href={STUDIO_ROUTES.new}>{STUDIO_COPY.ideas.startFromScratch}</Link>
            </Button>
            <Button asChild variant="outline" className="h-11">
              <Link href={STUDIO_ROUTES.home}>{B.back}</Link>
            </Button>
          </>
        }
      />
    );
  }
  const words = p.kind === "words";
  const blockText = p.block?.kind === "no_photo" ? B.needsPhoto(p.block.title) : p.block?.kind === "empty" ? (p.block.words ? B.needsLine : B.needsScene) : null;
  // A press with no product is refused as "not released" while the whole-picture step is off: say so, and say what works now.
  const noProduct = !words && !!p.wholePictureSoon && p.products.length === 0;
  const language = <LanguageField uid={uid} value={p.language} onChange={p.onLanguage} />;
  const canPress = p.previews === "on" && p.canMake && !p.block && p.quote.state === "quote" && !p.saving && !p.starting;
  return (
    <div className="space-y-5 pb-44 md:pb-28" data-slot="studio-brief">
      {/* 1. What we are making */}
      <section aria-labelledby={`${uid}-kind-label`} className="space-y-2">
        <h2 id={`${uid}-kind-label`} className="text-sm font-medium">
          {B.kind.label}
        </h2>
        <div className="grid grid-cols-3 gap-2">
          <div role="radiogroup" aria-labelledby={`${uid}-kind-label`} className="col-span-2 grid grid-cols-2 gap-2">
            {([["image", B.kind.picture], ["words", B.kind.words]] as const).map(([k, name]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={p.kind === k}
                disabled={p.saving && p.kind !== k}
                onClick={() => p.onKind(k)}
                className={cn(
                  "min-h-11 w-full rounded-md border p-2 text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  p.kind === k ? "border-primary bg-primary/10 font-medium" : "bg-background",
                )}
              >
                {name}
              </button>
            ))}
          </div>
          <p className="rounded-md border bg-muted/40 p-2 text-center text-sm text-muted-foreground">
            <span className="block">{B.kind.video}</span>
            <Badge variant="secondary" className="mt-1">
              {STUDIO_COPY.comingSoon.chip}
            </Badge>
          </p>
        </div>
        {words && <p className="text-xs text-muted-foreground">{B.wordsPlan.hint}</p>}
      </section>

      {/* 2. What the picture shows (picture only): above the products and the line */}
      {!words && (
        <section className="space-y-1.5" data-slot="studio-brief-scene">
          <Label htmlFor={`${uid}-scene`}>{B.scene.label}</Label>
          <Textarea
            id={`${uid}-scene`}
            data-field="scene"
            value={p.scene}
            maxLength={SCENE_MAX}
            rows={3}
            placeholder={B.scene.placeholder}
            aria-describedby={`${uid}-scene-hint`}
            onChange={(e) => p.onScene(e.target.value)}
          />
          <p id={`${uid}-scene-hint`} className="text-xs text-muted-foreground">
            {p.products.length > 0 ? B.scene.hintProduct : B.scene.hintNone} {B.line.counter(p.scene.length, SCENE_MAX)}
          </p>
        </section>
      )}

      {/* 2b. Start from scratch: where it will be used, and a reference photo */}
      {!words && p.scratch && <ScratchFields uid={uid} s={p.scratch} hasProducts={p.products.length > 0} />}

      {/* 3. Products */}
      <section aria-labelledby={`${uid}-products-label`} className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id={`${uid}-products-label`} className="text-sm font-medium">
            {words ? B.products.label : B.products.labelImage}
            {!words && <span className="ms-2 text-xs font-normal text-muted-foreground">{B.products.optional}</span>}
          </h2>
          <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" onClick={p.onChangeProducts}>
            {p.products.length === 0 && !words ? B.products.add : B.products.change}
          </Button>
        </div>
        {p.products.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{words ? B.products.none : B.products.noneImage}</p>
        ) : (
          <ul className="space-y-2">
            {p.products.map((pr) => (
              <li key={pr.id} className="flex items-center gap-3 rounded-lg border bg-card p-2">
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                  {pr.photoUrl ? (
                    <MediaImage src={pr.photoUrl} alt="" width={56} height={56} className="size-full object-cover" />
                  ) : (
                    <ImageOff aria-hidden="true" className="size-5 text-muted-foreground" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{pr.title}</span>
                  {!pr.hasPhoto && <span className="block text-xs text-muted-foreground">{B.products.noPhoto}</span>}
                  {pr.hasPhoto && pr.smallPhoto && <span className="block text-xs text-warning-on-tint">{B.products.smallPhoto}</span>}
                </span>
                {!pr.hasPhoto && p.addPhoto(pr.id, pr.title)}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 sm:h-8"
                  aria-label={B.products.remove(pr.title)}
                  onClick={() => p.onRemoveProduct(pr.id)}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. The line */}
      <section className="space-y-1.5">
        <Label htmlFor={`${uid}-line`}>{B.line.label}</Label>
        <Input
          id={`${uid}-line`}
          value={p.line}
          maxLength={LINE_MAX}
          placeholder={p.linePlaceholder}
          aria-describedby={`${uid}-line-hint`}
          onChange={(e) => p.onLine(e.target.value)}
          className="h-11"
        />
        <p id={`${uid}-line-hint`} className="text-xs text-muted-foreground">
          {B.line.hint} {B.line.counter(p.line.length, LINE_MAX)}
        </p>
      </section>

      {/* Words only: the platform is chosen before the words are written */}
      {words && <PlatformField uid={uid} value={p.platform} platforms={p.platforms} onChange={p.onPlatform} onRetry={p.onRetryPlatforms} />}

      {/* 5. Where it will go: the shape of the preview (a words-only post has no picture, so no shape) */}
      {!words && (
      <section aria-labelledby={`${uid}-shape-label`} className="space-y-1.5">
        <h2 id={`${uid}-shape-label`} className="text-sm font-medium">
          {B.shape.label}
        </h2>
        <div role="radiogroup" aria-labelledby={`${uid}-shape-label`} className="grid grid-cols-3 gap-2">
          {FORMATS.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={p.format === f}
              onClick={() => p.onFormat(f)}
              className={cn(
                "h-11 rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                p.format === f ? "border-primary bg-primary/10 font-medium" : "bg-background",
              )}
            >
              {STUDIO_COPY.formats[f]}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{B.shape.hint}</p>
      </section>
      )}

      {/* How many: always on the main screen (the approved Make page), because it sets the price on the button. */}
      <section>
        <CountField uid={uid} value={p.count} onChange={p.onCount} words={words} prices={p.countPrices} />
      </section>

      {/* Pro tools: the language is on the main screen; otherwise it sits under Options. */}
      {p.proTools && <section>{language}</section>}

      {/* 5. Options */}
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">{B.options.label}</summary>
        <div className="mt-3 space-y-4">
          {!p.proTools && language}
          {!words && (
          <div className="flex items-start justify-between gap-3">
            <div>
              <Label htmlFor={`${uid}-no-ai-people`}>{B.options.noAiPeople}</Label>
              <p className="text-xs text-muted-foreground">{B.options.noAiPeopleHint}</p>
            </div>
            <Switch id={`${uid}-no-ai-people`} checked={p.noAiPeople} onCheckedChange={p.onNoAiPeople} />
          </div>
          )}
        </div>
      </details>

      {p.brandNudge && !words && (
        <p className="text-sm text-muted-foreground">
          {B.brandNudge}{" "}
          <Link href={STUDIO_PATHS.brandKit} className="underline underline-offset-2">
            {B.brandNudgeLink}
          </Link>
        </p>
      )}

      {!words && p.alsoUsing && ((p.alsoUsing.taste ?? 0) > 0 || (p.alsoUsing.rules ?? 0) > 0) && (
        <div data-slot="studio-brief-also-using" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{B.alsoUsing.label}</span>
          {(p.alsoUsing.taste ?? 0) > 0 && (
            <Link href="/dashboard/studio/learned" className="rounded-full border bg-card px-3 py-1 hover:bg-accent">
              {B.alsoUsing.taste(p.alsoUsing.taste!)}
            </Link>
          )}
          {(p.alsoUsing.rules ?? 0) > 0 && (
            <Link href={STUDIO_PATHS.brandKit} className="rounded-full border bg-card px-3 py-1 hover:bg-accent">
              {B.alsoUsing.rules(p.alsoUsing.rules!)}
            </Link>
          )}
        </div>
      )}

      {/* The price and the button: a sticky bar above the tab bar. Previews not available yet: the designed coming-soon card instead. */}
      {p.previews === "coming_soon" ? (
        <ComingSoon
          title={words ? STUDIO_COPY.comingSoon.words.title : noProduct ? STUDIO_COPY.comingSoon.noProduct.title : STUDIO_COPY.comingSoon.previews.title}
          description={
            words ? STUDIO_COPY.comingSoon.words.description : noProduct ? STUDIO_COPY.comingSoon.noProduct.description : STUDIO_COPY.comingSoon.previews.description
          }
          actions={
            <>
              <Button type="button" className="h-11" disabled={!!p.block || p.saving || !p.canMake} onClick={p.onSave}>
                {B.savePlan}
              </Button>
              <Button asChild variant="outline" className="h-11">
                <Link href={STUDIO_ROUTES.home}>{STUDIO_COPY.comingSoon.backToIdeas}</Link>
              </Button>
              <p role="status" aria-live="polite" className="w-full text-sm text-muted-foreground">
                {p.planSaved ? B.planSaved : p.saveFailed ? B.saveFailed : blockText}
              </p>
            </>
          }
        />
      ) : (
        <div
          data-slot="studio-brief-bar"
          className={
            p.embedded
              ? "rounded-lg border bg-card p-3"
              : "fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-30 border-t bg-background p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] md:bottom-0 md:start-(--sidebar-width,0px)"
          }
        >
          <div className="mx-auto flex max-w-3xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              {p.previews === "unknown" ? (
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {STUDIO_COPY.quote.loading}
                </p>
              ) : p.block ? (
                <p className="text-sm text-muted-foreground" role="status">
                  {blockText}
                </p>
              ) : (
                <QuoteBlock
                  state={p.quote.state}
                  peaks={p.quote.peaks}
                  units={p.quote.units ?? p.count}
                  kind={words ? "total" : "previews"}
                  free={p.quote.free}
                  left={p.left}
                  help={!words}
                  onRetry={p.quote.onRetry}
                />
              )}
              {!p.canMake && <p className="text-sm text-muted-foreground">{STUDIO_COPY.refusal.askAnEditorToMake}</p>}
              {p.saveFailed && !p.refusal && (
                <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <p>{B.saveFailed}</p>
                  <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" onClick={p.onRetrySave}>
                    {STUDIO_COPY.refusal.tryAgain}
                  </Button>
                </div>
              )}
              {!p.block && p.previews === "on" && <p className="text-xs text-muted-foreground">{words ? B.wordsPlan.quoteNote : B.quoteNote}</p>}
            </div>
            <MakeButton
              disabled={!canPress}
              onClick={p.onMake}
              quote={p.starting ? undefined : p.quote}
              words={words}
              label={p.starting ? (words ? B.wordsPlan.starting : B.starting) : words ? B.wordsPlan.make(p.count) : B.make(p.count)}
            />
          </div>
          {p.refusal && (
            <div className="mx-auto mt-2 max-w-3xl">
              <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} makeInstead={p.makeInstead} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The Make button carries its price (rule E3): "up to N Peaks" from the quote of the saved plan, rounded as its quote line is (up for previews, to the nearest 5 for words), "free" for a free step, nothing while the quote is
 * not in or the business has no active plan (the quote line says why). The figure is the quote's, never ours.
 */
function MakeButton({ label, disabled, onClick, quote, words }: { label: string; disabled: boolean; onClick: () => void; quote: BriefViewProps["quote"] | undefined; words: boolean }) {
  const noPlan = useStudioNoPlan();
  const price = !quote || quote.state !== "quote" ? undefined : quote.free ? 0 : noPlan || quote.peaks === undefined ? undefined : { upTo: (words ? roundToFive : ceilToFive)(quote.peaks) };
  return (
    <PriceButton peaksIcon type="button" className="h-12 w-full sm:w-auto sm:min-w-44" disabled={disabled} onClick={onClick} price={price}>
      {label}
    </PriceButton>
  );
}

/** A plain card (not "coming soon") for the idea that has passed: same shape as the coming-soon card, no chip. */
function ComingSoonFreeCard({ title, description, actions }: { title: string; description: string; actions: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{actions}</div>
    </section>
  );
}
