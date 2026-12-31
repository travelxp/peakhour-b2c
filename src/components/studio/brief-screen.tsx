"use client";

import { canMakePictures } from "@/lib/studio-flow";
import { ceilToFive } from "@/lib/studio-shortlist";
import Link from "next/link";
import { planEditorHref, validPlanId } from "@/lib/plan-link";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Camera } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { DrivePicker } from "@/components/drive/drive-picker";
import { Button } from "@/components/ui/button";
import { BriefView, type BriefProduct } from "@/components/studio/brief-view";
import { ProductPicker } from "@/components/studio/product-picker";
import { usePeaksLeft } from "@/components/studio/studio-quote";
import { BRAND_KIT_QUERY_KEY, getBrandKit } from "@/lib/api/brand-kit";
import { ApiError } from "@/lib/api";
import type { PlanIdea, PostFormat, PostIdea } from "@/lib/api/creative";
import { PREVIEW_COUNTS } from "@/lib/api/creative-studio";
import type { BriefBody, BriefPatch, BriefUse, BriefWarning, PressQuote, PreviewCount } from "@/lib/api/creative-studio";
import {
  useCreateBrief,
  useConnectedChannels,
  useCreative,
  useDiscardBrief,
  usePatchBrief,
  usePress,
  usePressQuote,
  useUnsavedPreviewsQuote,
  useDiscardUnstarted,
  useProductImages,
  useStudioAbilities,
} from "@/hooks/use-studio-flow";
import { usePostIdeas, useStudioAvailability, useStudioPrefs } from "@/hooks/use-studio";
import { useMemory } from "@/hooks/use-studio-memory";
import { QUOTE_CLOCK_SKEW_MS } from "@/hooks/use-peaks-quote";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_CHANNELS } from "@/lib/studio-publish";
import {
  affordableCount,
  affordableUnits,
  isNotReleased,
  linePlaceholder,
  photoMediaIdsFor,
  PLAN_IDEA_KIND,
  planBlock,
  planIdeaLine,
  planIdeaScene,
  gotNoAnswer,
  receiptsOf,
  STUDIO_PATHS,
  studioRefusal,
  type StudioRefusal,
} from "@/lib/studio-flow";
import { alreadyBought, briefFromPlan, type HandOff } from "@/lib/studio-easy";

const B = STUDIO_COPY.brief;

export type BriefAction = "openPicker" | "changeProducts" | "focusScene";

interface Form {
  /** What is being made. Fixed once the plan is saved (the api holds it); changing it starts a new plan. */
  kind: "image" | "words";
  productIds: string[];
  /** Titles seen for products (the idea's, the Library's), so a row can name a product before its photo has loaded. */
  titles: Record<string, string>;
  /** Photos the merchant chose for a product, over the Library's. */
  photos: Record<string, { mediaId: string; url?: string }>;
  line: string;
  /** Picture only: what the picture should show. */
  scene: string;
  language: string;
  format: PostFormat;
  count: PreviewCount;
  /** undefined until touched: the business setting then decides (the api reads it). */
  noAiPeople: boolean | undefined;
  /** Words only: the platform the words are written for; null while none is chosen. */
  platform: string | null;
  /** Picture only: where it will be used; null until chosen. */
  use: BriefUse | null;
  /** Picture with no product only: the Drive photo it takes its look from. */
  reference: { mediaId: string; name?: string; url?: string } | null;
}

/** The api refused the reference in plain words (404 gone, 422 not a photo or too big, 409 not offered yet): the words are the merchant's to read, the rest of the plan stands. */
export function refusedReference(e: unknown, hasReference: boolean): boolean {
  if (!hasReference || !(e instanceof ApiError)) return false;
  if ((e.details as { reason?: string } | undefined)?.reason === "REFERENCE_COMING_SOON") return true;
  return (e.status === 404 || e.status === 422) && /reference/i.test(e.message);
}

const emptyForm = (kind: Form["kind"] = "image"): Form => ({ kind, productIds: [], titles: {}, photos: {}, line: "", scene: "", language: "en", format: "feed", count: 4, noAiPeople: undefined, platform: null, use: null, reference: null });

/**
 * The plan screen (UX spec S3). Where the plan comes from: `?idea=` (an idea of today), `?products=a,b` (a catalog row) or nothing (from
 * scratch); `?c=` is a plan already saved, which a refresh keeps.
 *
 * The plan is saved as it is edited (a draft brief, 800 ms after the last change) once previews are available, because the price of a press
 * is asked of the saved plan. While previews are not available nothing is saved until "Save this plan" is pressed, so no plan piles up
 * for a screen nobody can use. The price is asked when the bar is on screen; the receipts go back on the press.
 */
export function BriefScreen({
  embeddedIdeaId,
  planIdea,
  free,
  scratchFields,
  scratchGone,
  pendingAction = null,
  onActionDone,
  onProductsChange,
  startReference = null,
  startPlan = null,
}: {
  embeddedIdeaId?: string;
  planIdea?: PlanIdea;
  /** Make's "A product" and "Start from scratch": one blank plan the merchant fills in (products optional); switching between the two keeps it. */
  free?: boolean;
  /** Make's "Start from scratch": offer "Where will you use it?" and "Add a reference" while the plan has no product. */
  scratchFields?: boolean;
  /** The page has really moved to Make's "A product" start: the plan lets its use and reference go (once, in that same update). Viewing "An idea" or the other kind is NOT this. */
  scratchGone?: boolean;
  /**
   * One thing the page asked of this brief by a real press (never by a restored pick): "openPicker" opens the product picker when the plan has no product,
   * "changeProducts" opens it always, "focusScene" focuses the description box. Done once the plan is on screen, then `onActionDone` clears it.
   */
  pendingAction?: BriefAction | null;
  onActionDone?: () => void;
  /** Tells the page which products the plan holds, so step 1 reads the real list. */
  onProductsChange?: (ids: string[]) => void;
  /** A Drive photo the blank plan starts with as its reference (Drive's "Make variations"). Only Make's "Start from scratch" takes it. */
  startReference?: { mediaId: string; name?: string } | null;
  /** The plan of the simple Make page, for the blank plan opened from its "Advanced". Its draft, while nothing is made from it, is the one this plan saves to. */
  startPlan?: HandOff | null;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // Embedded in Make (the idea picked in the list): the idea is the prop, and the address holds none of the plan (no `?c=`), so picking
  // another idea never reopens the last one's saved plan.
  const embedded = embeddedIdeaId !== undefined || planIdea !== undefined || !!free;
  const ideaId = embedded ? embeddedIdeaId : params.get("idea");
  const productsParam = embedded ? null : params.get("products");
  const kindParam = embedded ? null : params.get("kind");
  /** `?count=2` (the plan's "Make 2 more versions"): how many previews the plan starts with. Anything but 2, 4 or 6 is the usual 4. */
  const countParam = embedded ? null : params.get("count");
  const savedId = embedded ? null : params.get("c");
  /** `?plan=<id>` (a Growth plan's "Make 2 more versions"): the plan this is made for, stored on the brief when it is created, and the way back. */
  const planParam = embedded ? null : params.get("plan");
  // ★checked ONCE: the body and the way back both use it (an id that is not an id is neither sent nor linked)
  const planId = validPlanId(planParam);

  const availability = useStudioAvailability();
  const { proTools } = useStudioPrefs();
  const { canMake } = useStudioAbilities();
  const ideas = usePostIdeas();
  const images = useProductImages();
  const left = usePeaksLeft();
  const brandKit = useQuery({ queryKey: BRAND_KIT_QUERY_KEY, queryFn: getBrandKit, staleTime: 5 * 60 * 1000, retry: false });
  // What already shapes the pictures (free reads Studio already makes elsewhere): a failed read leaves the chips out, never a "0".
  const memory = useMemory();
  const memoryFirst = memory.data?.pages[0];
  const alsoUsing = { taste: memoryFirst ? (memoryFirst.totalLines ?? null) : null, rules: brandKit.data ? (brandKit.data.effective.rules?.length ?? 0) : null };
  const brandEmpty = !!brandKit.data && brandKit.data.effective.colors.length === 0 && brandKit.data.effective.logos.length === 0;

  const idea: PostIdea | undefined = ideaId ? ideas.data?.ideas.find((i) => i.id === ideaId) : undefined;
  const ideaGone = !!ideaId && !savedId && ideas.data !== undefined && !idea;

  const [form, setForm] = useState<Form>(emptyForm);
  const [initialised, setInitialised] = useState(false);
  /** The words a plan idea filled in, as they were then (the idea can be changed in Content Plan while this is open: that is not the merchant's edit here). */
  const [filledIn, setFilledIn] = useState<{ line: string; scene: string } | null>(null);
  /** The price a first press was made at, kept until the saved plan has its own: a press that got no answer is tried again at the price that was shown. */
  const [pressedAt, setPressedAt] = useState<{ quote: PressQuote; snapshot: string } | null>(null);
  const [creativeId, setCreativeId] = useState<string | null>(savedId ?? (free ? (startPlan?.creativeId ?? null) : null));
  const [synced, setSynced] = useState<string | null>(null);
  /** A saved plan was just read into the form: what the api holds is that form, so it is adopted as saved before anything is sent. */
  const [hydrated, setHydrated] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  /** Whose save failed: Try again repeats exactly that, so it never makes (and charges for) previews the merchant did not ask for. */
  const [failedBy, setFailedBy] = useState<"autosave" | "press" | "save">("autosave");
  const [referenceNote, setReferenceNote] = useState<string | null>(null);
  /** The plan a save failed for: not sent again on a loop, and the price and the button wait until a save works. */
  const [failedSnapshot, setFailedSnapshot] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [planSaved, setPlanSaved] = useState(false);
  const [warnings, setWarnings] = useState<BriefWarning[]>([]);
  const [serverNoAi, setServerNoAi] = useState<boolean | undefined>(undefined);
  /** The platform the api holds for the plan: a change is sent only when the form differs from it (a plan that never had one never sends null). */
  const [serverPlatform, setServerPlatform] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** The api refused a press with no product as not released (the whole-picture step is off): its own card, separate from "previews are off". */
  // The quote's token when it was refused (empty when none was asked yet): a quote priced later has another token, which clears the card.
  const [wholeOff, setWholeOff] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [refusal, setRefusal] = useState<StudioRefusal | undefined>(undefined);
  const [releasedOff, setReleasedOff] = useState(false);

  const saved = useCreative(savedId ?? undefined);
  // the way back: this visit's plan, else the plan the saved brief was made for (`brief.planId`), so it survives a reload of `?c=`
  const backPlanId = planId ?? validPlanId(saved.data?.brief.planId);
  const discard = useDiscardBrief();
  const discardUnstarted = useDiscardUnstarted();
  /** The plan saved only for a press (not the merchant's own yet), and the plan whose last press got no answer. */
  const pressPlan = useRef<string | null>(null);
  const pressLost = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const create = useCreateBrief();
  const patch = usePatchBrief(creativeId ?? undefined);
  const press = usePress();

  // Library photos by product, from the Library list (the leading photo of each product).
  const libraryPhoto = useMemo(() => new Map(images.products.map((p) => [p.id, p])), [images.products]);
  const photoLookupDone = images.data !== undefined && !images.hasNextPage;

  // Look for any chosen product the first page of photos did not hold: its photo may be on a later page.
  useEffect(() => {
    if (form.productIds.some((id) => !libraryPhoto.has(id)) && images.hasNextPage && !images.isFetchingNextPage) void images.fetchNextPage();
  }, [form.productIds, libraryPhoto, images]);

  // Start the plan: from a saved plan, an idea, a catalog row's products, or blank.
  useEffect(() => {
    if (initialised) return;
    if (savedId) {
      const v = saved.data;
      if (!v) return;
      setForm({
        kind: v.kind,
        productIds: v.brief.productIds,
        titles: {},
        photos: Object.fromEntries(v.brief.photoMediaIds.map((m, i) => [v.brief.productIds[i]!, { mediaId: m }])),
        line: v.brief.line,
        scene: v.brief.scene ?? "",
        language: v.brief.language,
        format: v.brief.format,
        count: v.brief.count >= 2 && v.brief.count <= 6 ? (v.brief.count as PreviewCount) : 4,
        noAiPeople: undefined,
        platform: v.brief.platform ?? null,
        use: v.brief.use ?? null,
        // a reference whose file has left the Drive is not shown as chosen: the plan says so and the merchant picks another
        reference: v.brief.referenceMediaId && !v.reference?.gone ? { mediaId: v.brief.referenceMediaId, ...(v.reference?.name ? { name: v.reference.name } : {}), ...(v.reference?.thumbUrl ? { url: v.reference.thumbUrl } : {}) } : null,
      });
      setServerNoAi(v.brief.noAiPeople);
      setServerPlatform(v.brief.platform ?? null);
      if (v.reference?.gone) {
        setReferenceNote(STUDIO_COPY.brief.scratch.referenceGone);
        setGoneReference(true);
      }
      setScratchSeen(!!(v.brief.use || v.brief.referenceMediaId));
      setWarnings(v.warnings);
      setHydrated(true);
      setInitialised(true);
      return;
    }
    if (planIdea) {
      // A Content Plan idea: its words start the plan (the merchant can change them), and the product is theirs to pick. They fill in the description too, as the
      // approved Make page draws it: without one a plan with no product says nothing, so there was no price and nothing to press.
      const words = { line: planIdeaLine(planIdea), scene: planIdeaScene(planIdea) };
      setForm({ ...emptyForm(), ...words });
      setFilledIn(words);
      setInitialised(true);
      return;
    }
    if (ideaId) {
      if (ideas.data === undefined) return;
      const i = ideas.data.ideas.find((x) => x.id === ideaId);
      if (!i) {
        setInitialised(true);
        return;
      }
      setForm({
        ...emptyForm(kindParam === "words" ? "words" : "image"),
        productIds: i.productIds.slice(0, 3),
        titles: Object.fromEntries(i.products.map((p) => [p.id, p.title])),
        format: i.format,
      });
      setInitialised(true);
      return;
    }
    if (free && startPlan) {
      const b = briefFromPlan(startPlan.plan);
      setForm({
        ...emptyForm(),
        productIds: b.productIds,
        titles: Object.fromEntries(startPlan.plan.products.flatMap((p) => (p.title ? [[p.id, p.title]] : []))),
        // The photo chosen (or found) there is the photo used here.
        photos: Object.fromEntries(startPlan.plan.products.flatMap((p) => (p.mediaId ? [[p.id, { mediaId: p.mediaId, ...(p.photoUrl ? { url: p.photoUrl } : {}) }]] : []))),
        line: b.line,
        scene: b.scene ?? "",
        language: b.language,
        format: b.format,
      });
      setInitialised(true);
      return;
    }
    setForm({
      ...emptyForm(kindParam === "words" ? "words" : "image"),
      productIds: (productsParam ?? "").split(",").filter(Boolean).slice(0, 3),
      ...(countParam === "2" || countParam === "6" ? { count: Number(countParam) as PreviewCount } : {}),
      // Drive's "Make variations": the photo is the reference, and the plan is still the merchant's to describe and price before anything is made.
      ...(free && scratchFields && startReference ? { reference: { mediaId: startReference.mediaId, ...(startReference.name ? { name: startReference.name } : {}) } } : {}),
    });
    setInitialised(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the starting reference is read once, when the plan starts
  }, [initialised, savedId, saved.data, ideaId, ideas.data, productsParam, kindParam, countParam, planIdea]);

  // The page's one-shot ask, done exactly once when the plan is on screen. A brief that mounts with no ask does nothing.
  // A words plan has no picture to describe: "focus the description" first brings the plan back to a picture (the same path as the tile), then focuses.
  useEffect(() => {
    if (!pendingAction || !initialised) return;
    if (pendingAction === "focusScene") {
      if (form.kind === "words") {
        if (!saving) onKind("image");
        return;
      }
      rootRef.current?.querySelector<HTMLElement>('[data-field="scene"]')?.focus();
    } else if (pendingAction === "changeProducts" || form.productIds.length === 0) setPickerOpen(true);
    onActionDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAction, initialised, form.kind, saving]);

  // The page's step 1 reads the products the plan really holds.
  useEffect(() => {
    if (initialised) onProductsChange?.(form.productIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.productIds, initialised]);

  // A saved plan that has moved on (previews were made) belongs on the creative page.
  useEffect(() => {
    const status = saved.data?.status;
    if (status && status !== "brief" && status !== "previews_failed") router.replace(STUDIO_PATHS.creative(saved.data!.id));
  }, [saved.data, router]);

  const titleOf = (id: string) => form.titles[id] ?? libraryPhoto.get(id)?.title ?? "";
  const photoOf = (id: string) => form.photos[id]?.mediaId ?? libraryPhoto.get(id)?.photo?.mediaId;
  const hasPhoto = (id: string) => !!photoOf(id);
  const words = form.kind === "words";
  // The scratch fields (where it will be used, a reference) exist only on Make's "Start from scratch": nothing of them is sent from any other start.
  // A plan opened on its own page (`?c=`) that holds a use or a reference shows them too: a saved reference is never invisible.
  const [scratchSeen, setScratchSeen] = useState(false);
  const [goneReference, setGoneReference] = useState(false);
  const scratchOn = !words && (!!scratchFields || (!embedded && scratchSeen));
  const [scratchCleared, setScratchCleared] = useState(false);
  // Only a real move to the product start lets the use and the reference go, in the SAME update (a state change made while rendering is applied before anything is drawn or
  // saved), and the cleared fields are part of the autosave snapshot so the nulls really are sent. Looking at "An idea" or the other kind keeps them, and so does going back.
  if (!words && scratchGone && !scratchFields && (form.use !== null || form.reference !== null)) {
    setForm((f) => ({ ...f, use: null, reference: null }));
    setReferenceNote(null);
    setScratchCleared(true);
  } else if (scratchOn && scratchCleared) setScratchCleared(false);
  // A product on the plan takes the reference away (the api refuses both): the plan is told with null.
  if (form.productIds.length > 0 && form.reference) {
    setForm((f) => ({ ...f, reference: null }));
    setReferenceNote(null);
  }
  // The plan must say something: a picture needs a product or a scene, words a product or a line. Words only never needs a photo. While the Library's photos are
  // still being found, a plan with products waits (no block yet), as before.
  const block =
    words || photoLookupDone || form.productIds.every(hasPhoto)
      ? planBlock({ words, productIds: form.productIds, scene: form.scene, line: form.line, hasPhoto, titleOf: (id) => titleOf(id) || "your product" })
      : null;

  // The plan holds something to make from (a product, or the scene or line): until then nothing is saved and the bar says what to add.
  const saysSomething = form.productIds.length > 0 || (words ? form.line.trim() : form.scene.trim()) !== "";
  const body: BriefBody = {
    kind: form.kind,
    ...(planId ? { planId } : {}),
    ...(planIdea
      ? { ideaId: planIdea.id, ideaKind: PLAN_IDEA_KIND }
      : idea
        ? { ideaId: idea.id, ideaKind: idea.kind }
        : {}),
    productIds: form.productIds,
    line: form.line.trim(),
    // Picture only, and only when there is something: a create leaves an empty one off; a patch sends `""` to clear it (`scenePatch`).
    ...(!words && form.scene.trim() ? { scene: form.scene.trim() } : {}),
    language: form.language,
    format: form.format,
    ...(!words && form.noAiPeople !== undefined ? { noAiPeople: form.noAiPeople } : {}),
    photoMediaIds: words ? [] : photoMediaIdsFor(form.productIds, photoOf),
    count: form.count,
    ...(words && form.platform ? { platform: form.platform } : {}),
    // Picture only: where it will be used, and (with no product) the photo it takes its look from.
    // (only while the scratch fields are on screen: a plan that switched to a product start sends neither)
    ...(scratchOn && form.use ? { use: form.use } : {}),
    ...(scratchOn && form.reference && form.productIds.length === 0 ? { referenceMediaId: form.reference.mediaId } : {}),
  };
  // ★LOOKING AT A PLAN IDEA SAVES NOTHING. Its words are filled in for the merchant, so without this every idea clicked would be saved as a plan and Content Plan would say
  // "Plan started" about ideas nobody started. Until its words or its products are changed the price comes from the rate card and the plan is saved by the press itself.
  const unsavedIdea = !!filledIn && !creativeId && !words && form.productIds.length === 0 && form.scene === filledIn.scene && form.line === filledIn.line;
  const snapshot = JSON.stringify(scratchCleared ? { ...body, clearScratch: true } : body);
  // The platform goes to a saved plan only when it differs from what the api holds (so an unrelated edit never re-sends it); taking it back to "Not sure yet" is sent as
  // null. A new plan carries it in the body, or leaves it off.
  const scenePatch = words ? {} : { scene: form.scene.trim() };
  const platformPatch = words && form.platform !== serverPlatform ? { platform: form.platform } : {};
  // A saved plan is told what it holds now: `use` and the reference are taken away with null (a product on the plan takes the reference away, as the api requires).
  // Only while the scratch fields are on: after the switch to a product start the plan is told once to let both go (the api refuses a product beside a reference); before it, nothing is sent.
  const scratchPatch: Pick<BriefPatch, "use" | "referenceMediaId"> = words
    ? {}
    : scratchOn
      ? { use: form.use, referenceMediaId: form.reference && form.productIds.length === 0 ? form.reference.mediaId : null }
      : scratchCleared
        ? { use: null, referenceMediaId: null }
        : {};
  // A reference whose file has left the Drive: the plan says so (the note) and the api's copy is cleared ONCE, so a refused or stale id is never sent again.
  const goneSent = useRef(false);
  useEffect(() => {
    if (!goneReference || !creativeId || goneSent.current) return;
    goneSent.current = true;
    void patch.mutateAsync({ referenceMediaId: null } as BriefPatch).catch(() => undefined);
  }, [goneReference, creativeId, patch]);
  // The platforms the words can be written for: the channels the business has connected.
  const connected = useConnectedChannels(words);
  const platforms = {
    state: connected.isError ? ("failed" as const) : connected.data ? ("ready" as const) : ("loading" as const),
    // when the connected accounts cannot be read, every channel Studio writes for is offered (the choice is only which limits the words are written to)
    choices: STUDIO_CHANNELS.filter((c) => (connected.isError ? true : connected.data?.includes(c.key))).map((c) => ({ key: c.key, label: c.label })),
  };

  // Words only follows the text writer's own switch, not the picture maker's.
  // ★A PICTURE WITH NO PRODUCT NEEDS NO CUT-OUT, so it has its own switch: it must not say "coming soon" because product previews are off
  //  (owner report, 2026-12-28). With that switch off it still follows previews, which keeps the card that says what does work.
  const picturesOn = canMakePictures(availability.capabilities, form.productIds.length === 0);
  const switchedOn = words ? availability.capabilities.textAds === "on" : picturesOn;
  const previewsOn = availability.loading ? "unknown" : switchedOn && !releasedOff ? "on" : "coming_soon";
  // A plan with no product has no photos to look up, so it never waits for the Library.
  const syncable = initialised && !unsavedIdea && !hydrated && !ideaGone && previewsOn === "on" && canMake && saysSomething && (words || photoLookupDone || form.productIds.every(hasPhoto) || !!creativeId);
  /** The form holds something the api has not seen (being saved, waiting for the timer, or a save that failed). */
  /** A save the api settled with a refusal (nothing to make from, or not released yet): the card or the bar says so; it is not "still saving". */
  const settled = failedSnapshot === snapshot && !saveFailed;
  const dirty = syncable && synced !== snapshot && !settled;

  useEffect(() => {
    if (!hydrated) return;
    setSynced(snapshot);
    setHydrated(false);
  }, [hydrated, snapshot]);

  // Save the plan 800 ms after the last change: the first save makes it, later ones change it.
  useEffect(() => {
    // One save at a time: a later change waits for the one in flight, then the newest plan is sent.
    if (!syncable || saving || synced === snapshot || failedSnapshot === snapshot) return;
    const t = setTimeout(() => {
      void (async () => {
        setSaving(true);
        try {
          if (!creativeId) {
            const r = await create.mutateAsync(body);
            setCreativeId(r.creativeId);
            setWarnings(r.warnings);
            setServerNoAi(r.brief.noAiPeople);
            setServerPlatform(r.brief.platform ?? null);
            if (!embedded) {
              const next = new URLSearchParams(params.toString());
              next.set("c", r.creativeId);
              router.replace(`${pathname}?${next.toString()}`);
            }
          } else {
            const { kind: _kind, platform: _platform, planId: _planId, ...rest } = body;
            void _kind;
            void _platform;
            void _planId;
            const r = await patch.mutateAsync({ ...rest, ...scenePatch, ...scratchPatch, ...platformPatch } as BriefPatch);
            pressPlan.current = null; // the merchant changed it: it is their plan now
            setWarnings(r.warnings);
            setServerNoAi(r.brief.noAiPeople);
            setServerPlatform(r.brief.platform ?? null);
          }
          setSynced(snapshot);
          setSaveFailed(false);
          setFailedSnapshot(null);
        } catch (e) {
          if (refusedReference(e, scratchOn && form.productIds.length === 0 && !!form.reference)) {
            // The api's own plain words about the reference (not a photo, too big, gone, or not offered yet): the plan goes on without it and says so.
            setReferenceNote((e as ApiError).message);
            setForm((f) => ({ ...f, reference: null }));
            setSaveFailed(false);
            setFailedSnapshot(null);
          } else if (e instanceof ApiError && (e.code === "BRIEF_LOCKED" || e.code === "STATE_CONFLICT") && creativeId) {
            router.replace(STUDIO_PATHS.creative(creativeId));
          } else if (e instanceof ApiError && e.status === 404 && creativeId && pressPlan.current === creativeId) {
            // The plan was put away after a refused press, and that answer was lost: the merchant's edit starts a new one.
            pressPlan.current = null;
            setCreativeId(null);
          } else if (isNotReleased(e)) {
            if (!words && form.productIds.length === 0) {
              setWholeOff("");
              setSaveFailed(false);
              setFailedSnapshot(snapshot);
            } else setReleasedOff(true);
          } else if (e instanceof ApiError && (e.details as { reason?: string } | undefined)?.reason === "BRIEF_EMPTY") {
            // The api says the plan holds nothing to make from: the bar already says what to add, so no generic error; the save waits for a change.
            setSaveFailed(false);
            setFailedSnapshot(snapshot);
          } else {
            // The plan the api holds is still the old one: the price and the button stay off until a save works.
            setSaveFailed(true);
            setFailedBy("autosave");
            setFailedSnapshot(snapshot);
          }
        } finally {
          setSaving(false);
        }
      })();
    }, 800);
    return () => clearTimeout(t);
    // The body is derived from the form; its snapshot is the dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncable, saving, snapshot, synced, failedSnapshot, creativeId]);

  const quoteOn = syncable && !!creativeId && synced === snapshot && !saving && !block;
  // The quote is of the plan as saved: its key carries the saved snapshot, so a price asked of one content is never shown for another.
  // ★A picture press's quote takes its count from the request, never from the saved plan, so the key is the saved plan WITHOUT the count:
  //  switching 2 / 4 / 6 reads the price already held, and the chosen tab and the button are the same cache entry.
  const quoteVersion = synced === null ? undefined : words ? synced : JSON.stringify({ ...JSON.parse(synced), count: undefined });
  const savedQuote = usePressQuote(creativeId ?? undefined, "previews", words ? undefined : form.count, quoteOn, quoteVersion);
  const wholeCapOff = availability.capabilities.wholePicture !== "on";
  const unsavedQuoteOn = unsavedIdea && initialised && previewsOn === "on" && !wholeCapOff && canMake && !block;
  const unsavedQuote = useUnsavedPreviewsQuote(form.count, unsavedQuoteOn);
  // The price on each of the 2 / 4 / 6 tabs: the same two sources as the button's, one per count.
  const tabOn = quoteOn && !unsavedIdea && !words;
  const saved2 = usePressQuote(creativeId ?? undefined, "previews", 2, tabOn, quoteVersion);
  const saved4 = usePressQuote(creativeId ?? undefined, "previews", 4, tabOn, quoteVersion);
  const saved6 = usePressQuote(creativeId ?? undefined, "previews", 6, tabOn, quoteVersion);
  const unsaved2 = useUnsavedPreviewsQuote(2, unsavedQuoteOn);
  const unsaved4 = useUnsavedPreviewsQuote(4, unsavedQuoteOn);
  const unsaved6 = useUnsavedPreviewsQuote(6, unsavedQuoteOn);
  const tabQuotes: Partial<Record<PreviewCount, typeof savedQuote>> = unsavedIdea ? { 2: unsaved2, 4: unsaved4, 6: unsaved6 } : { 2: saved2, 4: saved4, 6: saved6 };
  const pressedAtGood = pressedAt?.snapshot === snapshot && pressedAt.quote.main.expiresAt - QUOTE_CLOCK_SKEW_MS > Date.now();
  const quote = unsavedIdea ? unsavedQuote : !savedQuote.quote && pressedAt && pressedAtGood ? { ...savedQuote, quote: pressedAt.quote } : savedQuote;
  // A refusal of a no-product press holds only while the plan has no product: adding one clears it.
  const quoteToken = quote.quote?.main.token ?? "";
  const wholeSoon = !words && form.productIds.length === 0 && (wholeOff === quoteToken || quote.notReleased || (previewsOn === "on" && wholeCapOff));
  const comingSoon = previewsOn === "coming_soon" || quote.notReleased || wholeSoon;

  const savePlan = async () => {
    setSaving(true);
    setSaveFailed(false);
    try {
      if (creativeId) {
        const { kind: _kind, platform: _platform, planId: _planId, ...rest } = body;
        void _kind;
        void _platform;
        void _planId; // the plan is linked when the brief is created; a patch never sends it
        const r = await patch.mutateAsync({ ...rest, ...scenePatch, ...scratchPatch, ...platformPatch } as BriefPatch);
        setServerPlatform(r.brief.platform ?? null);
      } else {
        const r = await create.mutateAsync(body);
        setCreativeId(r.creativeId);
        setServerPlatform(r.brief.platform ?? null);
      }
      pressPlan.current = null;
      setPlanSaved(true);
    } catch (e) {
      if (refusedReference(e, scratchOn && form.productIds.length === 0 && !!form.reference)) {
        // the same plain words as the autosave: the reference is left off and the merchant saves again
        setReferenceNote((e as ApiError).message);
        setForm((f) => ({ ...f, reference: null }));
      } else {
        setSaveFailed(true);
        setFailedBy("save");
      }
    } finally {
      setSaving(false);
    }
  };

  // The kind is the plan's own (the api holds it and a patch cannot change it): choosing the other one starts a new plan from what is on the screen.
  const onKind = (kind: Form["kind"]) => {
    // A save in flight would land on the plan the screen has just left: the tile waits for it (the view disables it too).
    if (kind === form.kind || saving) return;
    setForm((f) => ({ ...f, kind }));
    // What was said about the other kind (switched off, a refusal) is not said about this one.
    setReleasedOff(false);
    setWholeOff(null);
    setRefusal(undefined);
    if (creativeId) {
      // ★THE OLD BRIEF IS PUT AWAY, so the plan's "Made in Studio" list shows one entry after a switch, not two: only a brief made for THIS plan, still a plan with nothing made from it
      // (a brief that has moved on is left to the merchant). Through Studio's own delete; a failure leaves it listed, which is true.
      const old = saved.data;
      if (planId && (!old || (old.status === "brief" && old.brief.planId === planId))) discard.mutate(creativeId);
      setCreativeId(null);
      setSynced(null);
      setWarnings([]);
      if (!embedded) {
        const next = new URLSearchParams(params.toString());
        next.delete("c");
        const qs = next.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname);
      }
    }
  };

  // ★The simple page's suggestion is linked only once previews are bought: opening it here saves nothing about its idea.
  // (`patch` is of the plan on screen, which is the one pressed: it is saved before there is a price to press.)
  const linkIdea = async () => {
    const from = free ? startPlan?.plan : undefined;
    if (!from?.ideaId) return;
    // ★Only while the plan is still that suggestion: another product, or words instead of a picture, is not the idea that was suggested.
    const suggested = [...briefFromPlan(from).productIds].sort().join();
    if (form.kind !== "image" || [...form.productIds].sort().join() !== suggested) return;
    await patch.mutateAsync({ ideaId: from.ideaId, ...(from.ideaKind ? { ideaKind: from.ideaKind } : {}) }).catch(() => undefined);
  };

  const onMake = async () => {
    setRefusal(undefined);
    // ★NEVER A PRESS WITHOUT A PRICE ON SCREEN: with no receipt the api would charge the live rate. "Try again" lands here too, so it asks for the price instead.
    const shown = quote.quote;
    if (!shown) {
      void quote.refetch();
      return;
    }
    // Held for the whole press, so no autosave can change (or save again) the plan being made.
    setSaving(true);
    // Once the previews page is opening the button stays off: the press worked and its price is spent.
    let leaving = false;
    const open = (madeId: string) => {
      leaving = true;
      setPressedAt(null);
      if (mounted.current) router.push(STUDIO_PATHS.creative(madeId));
    };
    const dropPlan = () => {
      pressPlan.current = null;
      setCreativeId(null);
      setSynced(null);
    };
    const noAnswer: StudioRefusal = { code: "NETWORK", tone: "error", text: STUDIO_COPY.refusal.noAnswer, action: "retry" };
    try {
      let id = creativeId;
      if (!id) {
        if (!unsavedIdea) return;
        // The first press on an idea as it was filled in: the plan is saved now, then made at the price on the button.
        setSaveFailed(false);
        try {
          const r = await create.mutateAsync(body);
          id = r.creativeId;
          if (!mounted.current) {
            // The merchant went to another idea while the plan was being saved: nothing is made or charged where they cannot see it.
            void discardUnstarted.mutateAsync(id).catch(() => undefined);
            return;
          }
          pressPlan.current = id;
          setCreativeId(id);
          setSynced(snapshot);
          setPressedAt({ quote: shown, snapshot });
          setWarnings(r.warnings);
          setServerNoAi(r.brief.noAiPeople);
        } catch (e) {
          if (isNotReleased(e)) setWholeOff(quoteToken);
          else {
            setSaveFailed(true);
            setFailedBy("press");
          }
          return;
        }
      }
      // ★NEVER BUY IT TWICE. The last press of this plan got no answer, so it may have worked: a plan that has started is opened, not pressed again (the api would take that as
      // "more" and charge for it). When that can't be read either, nothing is pressed.
      if (pressLost.current === id) {
        try {
          if (await alreadyBought(id, { kind: "previews" })) {
            await linkIdea();
            open(id);
            return;
          }
        } catch {
          setRefusal(noAnswer);
          return;
        }
        // The merchant went elsewhere while it was being checked: nothing is made where they cannot see it.
        if (!mounted.current) return;
      }
      try {
        await press.mutateAsync({ id, kind: "previews", count: form.count, receipts: receiptsOf(shown) });
        await linkIdea();
        open(id);
      } catch (e) {
        if (gotNoAnswer(e)) {
          pressLost.current = id;
          setRefusal(noAnswer);
          return;
        } else {
          setPressedAt(null);
          // A plan saved only for this press is put away when nothing started, so coming back to the idea (after adding Peaks, say) leaves no empty copy. After a lost
          // answer "already running" may be that very press, so the plan stays.
          if (pressPlan.current === id && !(pressLost.current === id && e instanceof ApiError && e.code === "ACT_ALREADY_RUNNING") && (await discardUnstarted.mutateAsync(id).catch(() => false))) {
            dropPlan();
          }
        }
        const r = studioRefusal(e, words ? "Writing text ads" : "Making previews", words);
        // Switched off while the merchant was here: the same designed card, no error and no toast.
        if (r.tone === "not_released") {
          if (!words && form.productIds.length === 0) setWholeOff(quoteToken);
          else setReleasedOff(true);
        } else setRefusal(r);
      }
    } finally {
      if (!leaving) setSaving(false);
    }
  };

  // The chosen count shows the button's own quote, so the two can never differ.
  const countPrices: Partial<Record<PreviewCount, number>> = {};
  if (!words) {
    for (const k of PREVIEW_COUNTS) {
      const q = k === form.count ? quote.quote : tabQuotes[k]?.quote;
      if (q) countPrices[k] = ceilToFive(q.totalPeaks);
    }
    // a plan saved with 3 or 5 has its own tab too, outside 2 / 4 / 6
    if (quote.quote) countPrices[form.count] = ceilToFive(quote.quote.totalPeaks);
  }
  const requoteAll = () => {
    void quote.refetch();
    for (const k of PREVIEW_COUNTS) if (k !== form.count) void tabQuotes[k]?.refetch();
  };

  const unitPeaks = quote.quote?.main.perUnit?.peaksPerUnit;
  const instead = !words && refusal?.code === "CREDITS_EXHAUSTED" ? affordableUnits(refusal.left, unitPeaks, form.count, quote.quote?.cutout?.peaks ?? 0) : undefined;
  // What the balance covers, as the largest count the plan offers (2, 4 or 6): the button says the same number it sets.
  const insteadCount = affordableCount(instead);
  const makeInstead =
    insteadCount !== undefined && insteadCount < form.count
      ? { label: STUDIO_COPY.refusal.makeInstead(insteadCount, "previews"), onPress: () => { setForm((f) => ({ ...f, count: insteadCount })); setRefusal(undefined); } }
      : undefined;

  const warnFor = (id: string) => warnings.find((w) => w.productId === id && w.code === "SMALL_PHOTO");
  const products: BriefProduct[] = form.productIds.map((id) => ({
    id,
    title: titleOf(id) || "Product",
    photoUrl: form.photos[id]?.url ?? libraryPhoto.get(id)?.photo?.url,
    hasPhoto: words || hasPhoto(id),
    smallPhoto: !words && !!warnFor(id),
  }));

  const festival = idea?.kind === "festival" && typeof idea.facts.festival === "string" ? idea.facts.festival : null;
  const firstTitle = form.productIds[0] ? titleOf(form.productIds[0]) : null;

  const picked = (ids: string[], list: { id: string; title: string; photo?: { mediaId: string; url?: string } }[]) => {
    setWholeOff(null);
    // a refusal was of the plan as it was: with other products the other switch may apply
    setReleasedOff(false);
    // ★The photo shown in the picker is the one the brief uses (a linked Library photo is not in the store's photo list). A product already on the plan keeps the photo it has.
    const shown = Object.fromEntries(list.flatMap((p) => (p.photo ? [[p.id, { mediaId: p.photo.mediaId, url: p.photo.url }]] : [])));
    const keeps = (f: Form, id: string) => f.productIds.includes(id) && !!(f.photos[id] ?? libraryPhoto.get(id)?.photo);
    setForm((f) => ({ ...f, productIds: ids, photos: { ...f.photos, ...Object.fromEntries(Object.entries(shown).filter(([id]) => !keeps(f, id))) }, titles: { ...f.titles, ...Object.fromEntries(list.map((p) => [p.id, p.title])) } }));
  };

  const notFound = saved.error instanceof ApiError && saved.error.status === 404;
  const loadError: "gone" | "error" | undefined = savedId
    ? saved.data || saved.errorUpdatedAt === 0
      ? undefined
      : notFound
        ? "gone"
        : "error"
    : ideaId && !ideas.data && ideas.errorUpdatedAt > 0
      ? "error"
      : undefined;
  const status = !initialised && !loadError ? "loading" : "ready";
  const quoteState = quote.quote ? "quote" : quote.loading ? "loading" : quote.unavailable ? "unavailable" : "loading";

  return (
    <>
      <div ref={rootRef}>
      {backPlanId ? (
        <p className="mb-2 text-sm"><Link className="underline" href={planEditorHref(backPlanId)}>Back to the plan</Link></p>
      ) : null}
      <BriefView
        status={status}
        ideaGone={ideaGone}
        loadError={loadError}
        onRetryLoad={() => void (savedId ? saved.refetch() : ideas.refetch())}
        onRetrySave={() => {
          setSaveFailed(false);
          setFailedSnapshot(null);
          // An idea not saved yet has no autosave to run again.
          if (unsavedIdea && failedBy === "press") void onMake();
          else if (unsavedIdea && failedBy === "save") void savePlan();
        }}
        kind={form.kind}
        products={products}
        line={form.line}
        scene={form.scene}
        wholePictureSoon={wholeSoon && previewsOn === "on"}
        linePlaceholder={linePlaceholder({ festival, productTitle: firstTitle })}
        language={form.language}
        format={form.format}
        count={form.count}
        countPrices={countPrices}
        noAiPeople={form.noAiPeople ?? serverNoAi ?? availability.settings.noAiPeople}
        platform={form.platform}
        platforms={platforms}
        proTools={proTools}
        previews={comingSoon ? "coming_soon" : previewsOn}
        block={block}
        quote={{
          state: quoteState,
          peaks: quote.quote?.totalPeaks,
          units: form.count,
          free: quote.quote ? quote.quote.totalPeaks === 0 : false,
          onRetry: requoteAll,
        }}
        left={left}
        canMake={canMake}
        saving={saving || dirty}
        saveFailed={saveFailed && !(unsavedIdea && failedBy === "autosave")}
        planSaved={planSaved}
        starting={press.isPending}
        refusal={refusal}
        makeInstead={makeInstead}
        brandNudge={brandEmpty}
        alsoUsing={alsoUsing}
        embedded={embedded}
        scratch={
          scratchOn
            ? {
                use: form.use,
                onUse: (use) => setForm((f) => ({ ...f, use })),
                reference: form.reference,
                onClearReference: () => {
                  setReferenceNote(null);
                  setForm((f) => ({ ...f, reference: null }));
                },
                referenceNote,
                referenceState: availability.loading ? "unknown" : availability.capabilities.reference === "on" ? "on" : "coming_soon",
                pickReference: (label) => (
                  <DrivePicker
                    destination={{ kind: "page", use: "photo" }}
                    tabs={["drive", "upload"]}
                    requirePublicUrl={false}
                    single
                    addLabel={label}
                    trigger={
                      <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8">
                        <Camera aria-hidden="true" className="size-4" />
                        {label}
                      </Button>
                    }
                    onSelect={(assets) => {
                      const a = assets[0];
                      if (a) {
                        setReferenceNote(null);
                        setForm((f) => ({ ...f, reference: { mediaId: a.id, name: a.name || undefined, url: a.url || undefined } }));
                      }
                    }}
                  />
                ),
              }
            : undefined
        }
        onLine={(line) => setForm((f) => ({ ...f, line }))}
        onScene={(scene) => setForm((f) => ({ ...f, scene }))}
        onLanguage={(language) => setForm((f) => ({ ...f, language }))}
        onFormat={(format) => setForm((f) => ({ ...f, format }))}
        onCount={(count) => setForm((f) => ({ ...f, count }))}
        onKind={onKind}
        onNoAiPeople={(v) => setForm((f) => ({ ...f, noAiPeople: v }))}
        onPlatform={(platform) => setForm((f) => ({ ...f, platform }))}
        onRetryPlatforms={() => void connected.refetch()}
        onChangeProducts={() => setPickerOpen(true)}
        onRemoveProduct={(id) => {
          setWholeOff(null);
          setReleasedOff(false);
          setForm((f) => ({ ...f, productIds: f.productIds.filter((x) => x !== id) }));
        }}
        addPhoto={(productId, title) => (
          <DrivePicker
            destination={{ kind: "page", use: "photo" }}
            tabs={["drive", "upload"]}
            requirePublicUrl={false}
            addLabel={B.products.addPhoto}
            trigger={
              <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" aria-label={`${B.products.addPhoto}: ${title}`}>
                <Camera aria-hidden="true" className="size-4" />
                {B.products.addPhoto}
              </Button>
            }
            onSelect={(assets) => {
              const a = assets[0];
              if (a) setForm((f) => ({ ...f, photos: { ...f.photos, [productId]: { mediaId: a.id, url: a.url || undefined } } }));
            }}
          />
        )}
        onMake={() => void onMake()}
        onSave={() => void savePlan()}
        onRetry={() => void onMake()}
        onRequote={() => setRefusal(undefined)}
      />
      </div>
      <ProductPicker open={pickerOpen} onOpenChange={setPickerOpen} selected={form.productIds} onChange={picked} />
    </>
  );
}
