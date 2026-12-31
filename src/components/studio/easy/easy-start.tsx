"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PeaksText } from "@/components/peaks/peaks-text";
import { DrivePicker } from "@/components/drive/drive-picker";
import { ProductPicker } from "@/components/studio/product-picker";
import { useBusinessZoneState } from "@/hooks/use-business-zone";
import { EASY_TEXT_MAX, type EasyPlan } from "@/lib/api/studio-easy";
import { NO_PLAN_ACTION, NO_PLAN_COPY, NO_PLAN_HREF } from "@/lib/no-plan";
import { formatPeaks } from "@/lib/pricing";
import { showsLine } from "@/lib/studio-easy";
import { ADS_COPY as A, EASY_COPY as C } from "@/lib/studio-easy-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { shownPeaksUp } from "@/lib/studio-peaks";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { formatInBusinessZone } from "@/lib/zoned-format";
import { ComingSoon } from "@/components/studio/coming-soon";
import { RefusalNote } from "@/components/studio/refusal-note";
import type { StudioRefusal } from "@/lib/studio-flow";

export const CARD = "space-y-3 rounded-lg border bg-card p-4";
export const WHEN: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" };

export function Picture({ src, alt, className = "" }: { src?: string | null; alt: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- merchant media stays off the optimiser (see MediaImage)
    <img src={src} alt={alt} className={`w-full rounded-lg border object-cover ${className}`} />
  ) : (
    <div className={`flex w-full items-center justify-center rounded-lg border bg-muted p-3 text-center text-sm text-muted-foreground ${className}`}>{C.noPhoto}</div>
  );
}

/** What the price button of the plan shows, as the page knows it. */
export type PlanPrice =
  | { state: "loading" }
  | { state: "failed"; text: string; retry: () => void }
  | { state: "ready"; peaks: number }
  /** The balance is short: what is needed and held, and the price of two when the balance covers two. */
  | { state: "short"; need: number; have: number; fewer?: number }
  /** A product of the plan has no usable photo: nothing can be made until it has one, or another product is chosen. */
  | { state: "nophoto"; productId: string; title: string };

export interface PlanCardProps {
  plan: EasyPlan;
  /** A plan the merchant asked for says "Your plan"; a suggestion says "Peakhour suggests". */
  asked: boolean;
  canMake: boolean;
  noPlan: boolean;
  /** Previews are not available yet: the designed card instead of a price. */
  comingSoon: boolean;
  /** Options for this very plan are already there or on their way: the button shows them, free. */
  made: boolean;
  price: PlanPrice;
  pending: boolean;
  refusal?: StudioRefusal;
  /** How many options the price button asks for: the same number is quoted, shown and pressed. */
  count: number;
  /** Designed ads: the drawn button and line. */
  ads?: boolean;
  onMake: (count: number) => void;
  /** "Try again" after a refusal: the press that failed, and no other. */
  onRetry: () => void;
  onPhoto: (productId: string, photo: { mediaId: string; url?: string }) => void;
  onOtherProduct: (product: { id: string; title: string; mediaId?: string; photoUrl?: string }) => void;
  onShow: () => void;
  onRequote: () => void;
  /** Absent while there is only one suggestion. */
  onAnother?: () => void;
  /** Absent while changing is not available. */
  onChange?: (text: string) => void;
}

/** The one plan on the page: what it shows, says, where it goes and when, and the three things to press. */
export function PlanCard(p: PlanCardProps) {
  const { plan } = p;
  const [changing, setChanging] = useState(false);
  const [change, setChange] = useState("");
  const [note, setNote] = useState("");
  const [asked, setAsked] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const boxId = useId();
  const zone = useBusinessZoneState().zone;
  const when = plan.suggestedAt ? formatInBusinessZone(plan.suggestedAt, undefined, WHEN, plan.timeZone || zone) : "";
  const goes = plan.channel ? `${plan.channel.label}, ${p.ads && plan.format === "feed" ? A.postKind : C.postKind[plan.format]}` : "";
  const rows: Array<[string, string]> = [
    [C.shows, showsLine(plan)],
    [C.says, plan.line ?? ""],
    [C.goesTo, goes],
    [C.when, when],
  ];
  return (
    <section className={CARD} aria-labelledby={`${boxId}-title`} data-slot="studio-easy-plan">
      <div className="grid items-start gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
        <Picture src={plan.products[0]?.photoUrl} alt={plan.products[0]?.title || plan.title} className="max-h-96 min-h-44" />
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{p.asked ? C.yourPlan : C.suggests}</p>
          <h2 id={`${boxId}-title`} className="font-display text-xl font-semibold leading-tight">
            {plan.title}
          </h2>
          <p className="text-sm">{plan.why}</p>
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3.5 gap-y-1.5 text-sm">
            {rows
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          {p.comingSoon && <ComingSoon title={STUDIO_COPY.comingSoon.previews.title} description={STUDIO_COPY.comingSoon.previews.description} />}
          {p.canMake && !p.comingSoon && !p.made && p.price.state === "short" && !p.noPlan && (
            <p role="status" className="text-sm">
              <PeaksText>{(p.ads ? A.shortOf : C.shortOf)(p.count, shownPeaksUp(p.price.need), formatPeaks(p.price.have))}</PeaksText>
            </p>
          )}
          {p.ads && !p.made && !p.comingSoon && <p className="text-sm text-muted-foreground">{A.different}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {!p.canMake ? (
              // ★Never a greyed button: a viewer's press says who can.
              <Button type="button" className="h-11" onClick={() => setAsked(true)}>
                {C.askEditor}
              </Button>
            ) : p.made ? (
              <Button type="button" className="h-11" onClick={p.onShow}>
                {p.ads ? A.show : C.show}
              </Button>
            ) : p.comingSoon ? null : p.noPlan ? (
              <Button asChild className="h-11">
                <Link href={NO_PLAN_HREF}>{NO_PLAN_ACTION}</Link>
              </Button>
            ) : p.price.state === "nophoto" ? (
              <>
                <DrivePicker
                  destination={{ kind: "page", use: "photo" }}
                  tabs={["drive", "upload"]}
                  requirePublicUrl={false}
                  addLabel={C.addPhoto}
                  trigger={
                    <Button type="button" className="h-11">
                      {C.addPhoto}
                    </Button>
                  }
                  onSelect={(assets) => {
                    const a = assets[0];
                    const id = p.price.state === "nophoto" ? p.price.productId : "";
                    if (a && id) p.onPhoto(id, { mediaId: a.id, url: a.url || undefined });
                  }}
                />
                <Button type="button" variant="outline" className="h-11" onClick={() => setChoosing(true)}>
                  {C.otherProduct}
                </Button>
                <ProductPicker
                  open={choosing}
                  onOpenChange={setChoosing}
                  selected={[]}
                  max={1}
                  onChange={(_ids, picked) => {
                    const x = picked[0];
                    if (x) p.onOtherProduct({ id: x.id, title: x.title, ...(x.photo ? { mediaId: x.photo.mediaId, photoUrl: x.photo.url } : {}) });
                  }}
                />
              </>
            ) : p.price.state === "short" ? (
              <>
                <Button asChild className="h-11">
                  <Link href={STUDIO_PATHS.buyPeaks}>{C.addPeaks}</Link>
                </Button>
                {p.price.fewer !== undefined && (
                  <Button type="button" variant="outline" className="h-11" disabled={p.pending} onClick={() => p.onMake(2)}>
                    <PeaksText>{(p.ads ? A.make : C.make)(2, shownPeaksUp(p.price.fewer))}</PeaksText>
                  </Button>
                )}
              </>
            ) : p.price.state === "failed" ? (
              <Button type="button" variant="outline" className="h-11" onClick={p.price.retry}>
                {C.tryAgain}
              </Button>
            ) : (
              <Button type="button" className="h-11" disabled={p.pending || p.price.state !== "ready"} aria-busy={p.pending || p.price.state === "loading"} onClick={() => p.onMake(p.count)}>
                {p.price.state !== "ready" ? C.pricing : p.price.peaks === 0 ? (p.ads ? A.makeFree : C.makeFree)(p.count) : <PeaksText>{(p.ads ? A.make : C.make)(p.count, shownPeaksUp(p.price.peaks))}</PeaksText>}
              </Button>
            )}
            {p.canMake && p.onChange && (
              <Button type="button" variant="outline" className="h-11" aria-expanded={changing} aria-controls={boxId} onClick={() => setChanging((v) => !v)}>
                {C.change}
              </Button>
            )}
            {p.onAnother && (
              <Button type="button" variant="ghost" className="h-11" onClick={p.onAnother}>
                {C.another}
              </Button>
            )}
          </div>
          {p.canMake && p.noPlan && !p.made && <p className="text-sm text-muted-foreground">{NO_PLAN_COPY}</p>}
          {p.canMake && !p.made && !p.comingSoon && p.price.state === "nophoto" && <p role="status" className="text-sm">{C.noPhotoFor(p.price.title)}</p>}
          {p.canMake && !p.made && p.price.state === "failed" && <p role="alert" className="text-sm">{p.price.text}</p>}
          {asked && <p role="status" className="text-sm">{C.askEditorNote}</p>}
          {p.refusal && <RefusalNote refusal={p.refusal} onRetry={p.onRetry} onRequote={p.onRequote} />}
          {p.canMake && p.onChange && (
            <form
              id={boxId}
              hidden={!changing}
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!change.trim()) return setNote(C.changeEmpty);
                setNote("");
                p.onChange?.(change.trim());
              }}
            >
              <label htmlFor={`${boxId}-text`} className="block text-sm font-semibold">
                {C.changeLabel}
              </label>
              <Textarea id={`${boxId}-text`} value={change} maxLength={EASY_TEXT_MAX} placeholder={C.changePlaceholder} onChange={(e) => setChange(e.target.value)} />
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="outline" className="h-11">
                  {C.changeGo}
                </Button>
                <span role="status" className="text-sm text-muted-foreground">
                  {note}
                </span>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

/** "Or say what you want": a typed request, planned free. The chips only fill the box. */
export function SayBox({ product, onPlan }: { product?: string; onPlan: (text: string) => void }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const id = useId();
  const chips = [...(product ? [C.chipOffer(product), C.chipHow(product)] : []), C.chipThanks];
  return (
    <form
      className={CARD}
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) {
          setNote(C.planEmpty);
          document.getElementById(id)?.focus();
          return;
        }
        setNote("");
        onPlan(text.trim());
      }}
    >
      <h2 className="font-display text-base font-semibold">
        <label htmlFor={id}>{C.sayTitle}</label>
      </h2>
      <Textarea id={id} value={text} maxLength={EASY_TEXT_MAX} placeholder={C.sayPlaceholder} className="text-base" onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <button key={c} type="button" className="min-h-9 rounded-full border bg-card px-3.5 text-start text-[13px] hover:bg-accent" onClick={() => setText(c.slice(0, EASY_TEXT_MAX))}>
            {c}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-11">
          {C.planGo}
        </Button>
        <span className="text-sm text-muted-foreground">{C.planNote}</span>
      </div>
      <p role="status" className="text-sm">
        {note}
      </p>
    </form>
  );
}
