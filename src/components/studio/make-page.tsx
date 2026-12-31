"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/console/page-states";
import { StudioSteps } from "@/components/studio/studio-steps";
import { HeartStepNote } from "@/components/studio/make-heart-note";
import type { BriefAction } from "@/components/studio/brief-screen";
import { useIdeaNotNow } from "@/hooks/use-idea-not-now";
import { useJobs } from "@/hooks/use-jobs";
import { useStudioAbilities, useShortlistCount, useStoreProductCount } from "@/hooks/use-studio-flow";
import { useLibrary } from "@/hooks/use-studio-library";
import { usePlanIdeas, usePostIdeas, useStudioPrefs } from "@/hooks/use-studio";
import type { PlanIdea, PostIdea } from "@/lib/api/creative";
import type { LibraryItem } from "@/lib/api/creative";
import { goodUntil, ideasFeedStatus, STUDIO_ROUTES } from "@/lib/studio";
import { STUDIO_COPY } from "@/lib/studio-copy";
import { STUDIO_PATHS } from "@/lib/studio-flow";
import { channelLabel } from "@/lib/studio-publish";
import { useStudioStop } from "@/components/studio/use-studio-stop";
import { jobLine, studioJobs, workHref } from "@/lib/studio-strip";

import { formatInBusinessZone } from "@/lib/zoned-format";
import type { HandOff } from "@/lib/studio-easy";
// The brief (and its product picker) loads after the page paints.
// The previews of the picked idea (step 3) load only once an idea with previews is picked.
const HeartStepPreviews = dynamic(() => import("@/components/studio/make-heart-step").then((m) => m.HeartStepPreviews), { ssr: false });
const BriefScreen = dynamic(() => import("@/components/studio/brief-screen").then((m) => m.BriefScreen), { ssr: false });

const M = STUDIO_COPY.make;

/** The three ways to start, and the key the last pick is remembered under in this browser. */
export type MakeStart = "product" | "idea" | "scratch";
export const START_KEY = "studio.make.start";
const STARTS: MakeStart[] = ["product", "idea", "scratch"];
export const isMakeStart = (v: unknown): v is MakeStart => typeof v === "string" && (STARTS as string[]).includes(v);

/** This browser's last pick (a browser that blocks storage remembers nothing). Read on the client only; the server renders none. */
function readStoredStart(): string | null {
  try {
    return window.localStorage.getItem(START_KEY);
  } catch {
    return null;
  }
}
const subscribeNever = () => () => {};

/** Where Make opens: `?start=` in the address wins, then the last pick in this browser, then nothing (a first visit picks nothing for the merchant). */
export function initialStart(urlValue: string | null, stored: string | null): MakeStart | null {
  if (isMakeStart(urlValue)) return urlValue;
  return isMakeStart(stored) ? stored : null;
}

/** The row title of an idea: its first product, or the kind of idea when it names none. */
export function ideaTitle(idea: PostIdea): string {
  return idea.products[0]?.title ?? STUDIO_COPY.kinds[idea.kind] ?? idea.kind;
}

/** Finals made before from any of this idea's products, newest first (the Library has no idea link, so the product is the match). */
export function madeForIdea(idea: PostIdea, items: LibraryItem[]): LibraryItem[] {
  const ids = new Set(idea.productIds);
  return items.filter((i) => i.productIds.some((p) => ids.has(p))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * The line under the idea chips: which idea is picked, where and when it posts, and how many previews are already kept ("3 previews already kept"). Empty parts are left out;
 * nothing is said about previews that were never made.
 */
export function pickedLine(idea: PlanIdea): { text: string; kept: string | null } {
  const parts = [idea.title, planChannels(idea.channels), ideaDay(idea.targetDate) ? `post on ${ideaDay(idea.targetDate)}` : ""].filter(Boolean);
  const n = idea.made.keptPreviews;
  return { text: parts.join(" · "), kept: n > 0 ? `${n} ${n === 1 ? "preview" : "previews"} already kept` : null };
}

/** A day, as "12 Dec"; empty when the idea has none. */
export function ideaDay(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
}

/** What Studio has made for a Content Plan idea, in the words of the prototype's rows ("3 previews kept", "nothing made yet"). */
export function planMadeLine(made: PlanIdea["made"]): string {
  if (made.hasFinal) return "Final made";
  if (made.keptPreviews > 0) return `${made.keptPreviews} ${made.keptPreviews === 1 ? "preview" : "previews"} kept`;
  if (made.plans > 0) return "Plan started";
  return "Nothing made yet";
}

/** The channels an idea is for, as plain names ("Instagram, LinkedIn"). */
export function planChannels(channels: string[]): string {
  return channels.map(channelLabel).join(", ");
}

/** Page header actions: the Shortlist with its count, and Made in Studio in Drive. */
export function MakeHeaderActions() {
  const { data: count } = useShortlistCount();
  return (
    <>
      <Button asChild variant="outline">
        <Link href={STUDIO_PATHS.shortlist}>{count ? `Shortlist · ${count}` : "Shortlist"}</Link>
      </Button>
      <Button asChild variant="outline">
        <Link href="/dashboard/drive?filter=studio">Made in Studio, in Drive</Link>
      </Button>
    </>
  );
}

/** Running now: Studio's jobs that are in progress. A read that fails says so with Try again; it never reads as "nothing running". */
export function RunningNow() {
  const q = useJobs("active");
  const { canMake } = useStudioAbilities();
  const { proTools } = useStudioPrefs();
  const jobs = useMemo(() => studioJobs(q.data?.rows ?? []), [q.data]);
  const { press, stoppingId, box } = useStudioStop(jobs);
  if (q.isPending && !q.isError) return <LoadingState shape="list" label="Loading running jobs" />;
  if (q.isError && jobs.length === 0) return <ErrorState what="what Studio is making now" reason="It may still be running." onRetry={() => void q.refetch()} />;
  if (jobs.length === 0) return null;
  return (
    <section id={M.runningId} aria-labelledby="studio-running" className="scroll-mt-20 space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="studio-running" className="font-display text-base font-semibold">
          Running now
        </h2>
        <span className="text-sm text-muted-foreground">
          {jobs.length} {jobs.length === 1 ? "job" : "jobs"} · <Link href="/dashboard/activity" className="underline underline-offset-2">Open Activity</Link>
        </span>
      </div>
      <ul className="divide-y">
        {jobs.map((j) => {
          const to = workHref(j, proTools, STUDIO_PATHS);
          return (
            <li key={j.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <Loader2 aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
              <span className="min-w-0 flex-1" role="status" aria-live="polite">
                {jobLine(j)}
              </span>
              <Link href={to} className="underline underline-offset-2">
                {STUDIO_COPY.strip.see}
              </Link>
              {canMake && (
                <Button type="button" variant="ghost" size="sm" disabled={j.stopping || stoppingId === j.id} onClick={() => press(j)}>
                  {j.stopping || stoppingId === j.id ? STUDIO_COPY.strip.stopping : STUDIO_COPY.strip.stop}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {q.isError && <ErrorState what="the status of some jobs" reason="They may still be running." onRetry={() => void q.refetch()} />}
      {box}
    </section>
  );
}

/** Already made for this idea: finals from the idea's products. */
function AlreadyMade({ idea }: { idea: PostIdea }) {
  const lib = useLibrary({ view: "made", page: 1 });
  const rows = lib.data ? madeForIdea(idea, lib.data.items).slice(0, 5) : [];
  return (
    <section aria-labelledby="studio-made" className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="studio-made" className="font-display text-base font-semibold">
          Already made for this idea
        </h2>
        <Link href="/dashboard/drive?filter=studio" className="text-sm underline underline-offset-2">
          Open in Drive
        </Link>
      </div>
      {lib.isPending && !lib.isError && <LoadingState shape="list" label="Loading what is already made" />}
      {lib.isError && <ErrorState what="what is already made" onRetry={() => void lib.refetch()} />}
      {lib.data && rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing made from these products yet.</p>}
      {rows.length > 0 && (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <b className="font-medium">{r.headline || "Your post"}</b>
                <span className="block text-micro text-muted-foreground">
                  {r.status === "has_final" ? "Final saved in Drive › Made in Studio" : r.status === "making_previews" ? "Previews being made" : "Previews ready"} ·{" "}
                  {formatInBusinessZone(r.updatedAt, undefined, { day: "numeric", month: "short" })}
                </span>
              </span>
              <Button asChild size="sm" variant="outline">
                <Link href={STUDIO_PATHS.creative(r.id)}>{r.status === "has_final" ? "Open" : "See previews"}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Plans saved for later (the old Library's "Saved plans"): reachable from Make, each opens its plan. A failed read says so. */
function SavedPlans() {
  const lib = useLibrary({ view: "plans", page: 1 });
  if (lib.isPending && !lib.isError) return null;
  if (lib.isError) return <ErrorState what="your saved plans" onRetry={() => void lib.refetch()} />;
  const rows = lib.data?.items ?? [];
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="studio-plans" className="space-y-2 rounded-lg border bg-card p-4">
      <h2 id="studio-plans" className="font-display text-base font-semibold">
        Saved plans
      </h2>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{r.headline || "Your plan"}</span>
            <Button asChild size="sm" variant="outline">
              <Link href={`${STUDIO_ROUTES.new}?c=${encodeURIComponent(r.id)}`}>Open plan</Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where Make's ideas come from: the products and the calendar, or the Content Plan. */
function IdeaSourceChips({ source, onPick, products, plan }: { source: "products" | "plan"; onPick: (s: "products" | "plan") => void; products: number | null; plan: number | null }) {
  const chip = (id: "products" | "plan", label: string, n: number | null) => (
    <button
      key={id}
      type="button"
      aria-pressed={source === id}
      onClick={() => onPick(id)}
      className={`min-h-9 rounded-full border px-3.5 text-[13px] transition-colors ${source === id ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-accent"}`}
    >
      {label}
      {n !== null && <em className="ms-1.5 not-italic opacity-70">{n}</em>}
    </button>
  );
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Where the ideas come from">
      {chip("products", "Ideas from your products", products)}
      {chip("plan", "Ideas from Content Plan", plan)}
    </div>
  );
}


/** "Picked: Christmas hamper teaser · Instagram · post on 12 Dec · 3 previews already kept. Open in Content Plan". */
function PickedLine({ idea }: { idea: PlanIdea }) {
  const l = pickedLine(idea);
  return (
    <p className="text-sm text-muted-foreground" data-slot="studio-picked">
      Picked: <b className="font-medium text-foreground">{l.text}</b>
      {l.kept ? ` · ${l.kept}` : ""}. <Link href="/dashboard/content/plan" className="underline underline-offset-2">Open in Content Plan</Link>
    </p>
  );
}

/** One radio card of the start choice. */
const CARD = "flex min-h-11 w-full flex-col items-start gap-0.5 rounded-lg border p-3 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/** Step 1: three choices as a radio group. Arrows move and pick; the tab stop is the picked card (the first while none is). Nothing is picked for a first visit. */
export function StartChoice({ value, onPick, counts }: { value: MakeStart | null; onPick: (s: MakeStart, viaArrow?: boolean) => void; /** What the store holds, once read: a card says its count only when it is known and above none (an unread or failed count never shows as 0). */ counts?: { products: number | null; plan: number | null } }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const cards: Array<[MakeStart, { title: string; text: string }]> = [
    ["product", M.start.product],
    ["idea", M.start.idea],
    ["scratch", M.start.scratch],
  ];
  // The standard radio pattern: an arrow moves the focus AND picks.
  const move = (from: number, step: number) => {
    const to = (from + step + cards.length) % cards.length;
    refs.current[to]?.focus();
    onPick(cards[to]![0], true);
  };
  return (
    <div role="radiogroup" aria-label={M.start.label} className="grid gap-2 sm:grid-cols-3">
      {cards.map(([key, c], i) => (
        <button
          key={key}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={value === key}
          // One tab stop for the group: the picked card, or the first while none is picked.
          tabIndex={value === key || (value === null && i === 0) ? 0 : -1}
          onClick={() => onPick(key)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
              e.preventDefault();
              move(i, 1);
            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
              e.preventDefault();
              move(i, -1);
            }
          }}
          className={`${CARD} ${value === key ? "border-primary bg-primary/10" : "bg-background hover:bg-accent"}`}
        >
          <span className="font-medium">{c.title}</span>
          <span className="text-sm text-muted-foreground">
            {key === "product" && counts?.products ? (
              <>
                <strong className="font-semibold text-foreground">{counts.products}</strong>
                {M.start.productFact.rest}
              </>
            ) : key === "idea" && counts?.plan ? (
              <>
                <strong className="font-semibold text-foreground">{counts.plan}</strong>
                {M.start.ideaFact.rest(counts.plan)}
              </>
            ) : (
              c.text
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

/** A row of the ideas list: the button that picks the idea, and an optional action beside it. */
function IdeaRow({ selected, onPick, children, action }: { selected: boolean; onPick: () => void; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2 px-2 py-1 ${selected ? "bg-primary/10" : ""}`}>
      <button type="button" aria-pressed={selected} onClick={onPick} className="flex min-h-11 min-w-0 flex-1 items-start rounded-md p-1 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {children}
      </button>
      {action}
    </li>
  );
}

/** The Content Plan ideas as one compact list. A failed read says so; it never reads as "no ideas". */
function PlanIdeasList({ q, selectedId, onPick }: { q: ReturnType<typeof usePlanIdeas>; selectedId: string | null; onPick: (id: string) => void }) {
  const status = ideasFeedStatus(q);
  const list = q.data?.ideas ?? [];
  if (status === "loading") return <LoadingState shape="list" label="Loading ideas from Content Plan" />;
  if (status === "offline") return <ErrorState what="your Content Plan ideas" reason="You're offline." onRetry={() => void q.refetch()} />;
  if (status === "error") return <ErrorState what="your Content Plan ideas" onRetry={() => void q.refetch()} />;
  if (list.length === 0) {
    return (
      <EmptyState
        title="No ideas waiting in Content Plan"
        text="Ideas you plan in Content Plan show up here to make pictures for."
        action={
          <Button asChild variant="outline">
            <Link href="/dashboard/content/plan">Open Content Plan</Link>
          </Button>
        }
      />
    );
  }
  return (
    <ul aria-label="Ideas from Content Plan" className="divide-y rounded-lg border bg-card">
      {list.map((i) => (
        <IdeaRow key={i.id} selected={i.id === selectedId} onPick={() => onPick(i.id)}>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium">{i.title}</span>
              <span className="shrink-0 text-micro text-muted-foreground">{ideaDay(i.targetDate)}</span>
            </span>
            <span className="block truncate text-micro text-muted-foreground">
              Idea from Content Plan{i.channels.length > 0 ? ` · ${planChannels(i.channels)}` : ""} · {planMadeLine(i.made)}
            </span>
          </span>
        </IdeaRow>
      ))}
    </ul>
  );
}

/** The ideas from the products and the calendar as one compact list, each with its reason and "Not now". */
function ProductIdeasList({
  q,
  visible,
  selectedId,
  onPick,
  onNotNow,
  onScratch,
}: {
  q: ReturnType<typeof usePostIdeas>;
  visible: PostIdea[];
  selectedId: string | null;
  onPick: (id: string) => void;
  onNotNow: (i: PostIdea) => void;
  onScratch: () => void;
}) {
  const status = ideasFeedStatus(q);
  if (status === "loading") return <LoadingState shape="list" label="Loading ideas" />;
  if (status === "offline") return <ErrorState what="your ideas" reason="You're offline." onRetry={() => void q.refetch()} />;
  if (status === "error") return <ErrorState what="your ideas" onRetry={() => void q.refetch()} />;
  if (visible.length === 0) {
    return (
      <EmptyState
        title="No ideas right now"
        text="Ideas come from your products and the calendar. You can still start from scratch."
        action={
          <Button type="button" variant="outline" onClick={onScratch}>
            {STUDIO_COPY.ideas.startFromScratch}
          </Button>
        }
      />
    );
  }
  return (
    <>
      <ul aria-label="Ideas from your products" className="divide-y rounded-lg border bg-card">
        {visible.map((i) => (
          <IdeaRow
            key={i.id}
            selected={i.id === selectedId}
            onPick={() => onPick(i.id)}
            action={
              <Button type="button" variant="ghost" size="sm" className="h-11 shrink-0 sm:h-8" onClick={() => onNotNow(i)}>
                {STUDIO_COPY.ideas.notNow}
              </Button>
            }
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{ideaTitle(i)}</span>
                <span className="shrink-0 text-micro text-muted-foreground">{goodUntil(i) ?? ""}</span>
              </span>
              <span className="block text-micro text-muted-foreground">
                {STUDIO_COPY.kinds[i.kind] ?? i.kind} · {STUDIO_COPY.formats[i.format] ?? i.format}
              </span>
              <span className="block text-micro text-muted-foreground">{i.reason}</span>
            </span>
          </IdeaRow>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{STUDIO_COPY.ideas.footerNote}</p>
    </>
  );
}

/** The one line under the steps: how previews, hearts and the final fit together. "N running" jumps to Running now while jobs run. */
export function HowItWorks({ running }: { running: number }) {
  return (
    <p className="text-sm text-muted-foreground" data-slot="studio-how-it-works">
      {M.howItWorks}
      {running > 0 && (
        <>
          {" "}
          <a href={`#${M.runningId}`} className="underline underline-offset-2">
            {M.running(running)}
          </a>
        </>
      )}
    </p>
  );
}

const CARD_SECTION = "space-y-3 rounded-lg border bg-card p-4";

/** Studio › Make: four steps on one page. Step 1 chooses what to make, step 2 is the brief, steps 3 and 4 say where hearts and the final happen. */
export function MakePage({ startPlan = null }: { /** Opened from the simple page: its plan fills the blank brief. */ startPlan?: HandOff | null } = {}) {
  const params = useSearchParams();
  const urlStart = params.get("start");
  // Drive's "Make variations" opens "Start from scratch" with that file as the reference (`?reference=<file id>&referenceName=`).
  const referenceId = params.get("reference");
  const referenceName = params.get("referenceName");
  const startReference = useMemo(() => (referenceId && urlStart === "scratch" ? { mediaId: referenceId, ...(referenceName ? { name: referenceName } : {}) } : null), [referenceId, referenceName, urlStart]);
  const router = useRouter();
  const pathname = usePathname();
  const ideas = usePostIdeas();
  const status = ideasFeedStatus(ideas);
  const list = ideas.data?.ideas;
  const { hidden, announcement, onNotNow } = useIdeaNotNow(list, ideas.data?.coolingDays);
  const visible = (list ?? []).filter((i) => !hidden.has(i.id));
  const plan = usePlanIdeas();
  const planStatus = ideasFeedStatus(plan);
  const { data: shortlistCount } = useShortlistCount();
  const storeProducts = useStoreProductCount();
  const running = useJobs("active");
  const runningCount = useMemo(() => studioJobs(running.data?.rows ?? []).length, [running.data]);

  // The merchant's own pick wins; until then Make opens where the address or this browser's last pick says, and on nothing for a first visit.
  const stored = useSyncExternalStore(subscribeNever, readStoredStart, () => null);
  const [userStart, setUserStart] = useState<MakeStart | null>(null);
  const start = userStart ?? (startPlan ? (startPlan.plan.products.length > 0 ? "product" : "scratch") : initialStart(urlStart, stored));
  const [products, setProducts] = useState<string[]>([]);
  const [ideaId, setIdeaId] = useState<string | null>(null);
  // What a real press asked of the one brief that holds "A product" and "Start from scratch": open its picker, or focus its description box. Only a press
  // sets it (never an arrow, a restored pick or `?start=`); the brief does it once it is on screen and clears it.
  const [pending, setPending] = useState<BriefAction | null>(null);
  const pick = (s: MakeStart, viaArrow = false) => {
    setUserStart(s);
    try {
      window.localStorage.setItem(START_KEY, s);
    } catch {
      // not remembered
    }
    // A pick of the merchant's own makes the address stop saying "start", so a reload opens on this browser's last pick.
    if (params.has("start")) {
      const next = new URLSearchParams(params.toString());
      next.delete("start");
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    }
    if (viaArrow) return;
    setPending(s === "product" ? "openPicker" : s === "scratch" ? "focusScene" : null);
  };

  // Ideas: the products' list or the Content Plan's. The merchant's pick wins; until then the products', or the plan's when the products have none and the plan has some.
  const [picked, setPicked] = useState<"products" | "plan" | null>(null);
  const source = picked ?? (status === "ready" && visible.length === 0 && planStatus === "ready" && (plan.data?.ideas.length ?? 0) > 0 ? "plan" : "products");
  const productIdea = start === "idea" && source === "products" ? visible.find((i) => i.id === ideaId) : undefined;
  const planIdea = start === "idea" && source === "plan" ? plan.data?.ideas.find((i) => i.id === ideaId) : undefined;

  // The free brief (product and scratch) stays mounted, hidden, while an idea is shown, so going back keeps the typed plan and its saved copy.
  const free = start !== null && (
    <div hidden={start === "idea"} data-slot="studio-free-brief">
      <BriefScreen key="free" free scratchFields={start === "scratch"} scratchGone={start === "product"} pendingAction={pending} onActionDone={() => setPending(null)} onProductsChange={setProducts} startReference={startReference} startPlan={startPlan} />
    </div>
  );
  let describe: React.ReactNode;
  if (start === null) describe = <p className="text-sm text-muted-foreground">{M.start.pickStart}</p>;
  else if (start !== "idea") describe = null;
  else if (productIdea) {
    describe = (
      <>
        <p className="text-sm text-muted-foreground">{productIdea.reason}</p>
        <BriefScreen key={productIdea.id} embeddedIdeaId={productIdea.id} />
      </>
    );
  } else if (planIdea) {
    describe = (
      <>
        <PickedLine idea={planIdea} />
        {planIdea.summary && <p className="text-sm text-muted-foreground">“{planIdea.summary}”</p>}
        <BriefScreen key={planIdea.id} planIdea={planIdea} />
      </>
    );
  } else describe = <p className="text-sm text-muted-foreground">{M.start.pickIdea}</p>;
  // Step 3 shows the previews already made for the picked Content Plan idea (its newest plan with previews); any other start says where hearts happen.
  const heartCreativeId = planIdea?.made.latestCreativeId ?? null;
  // Step 2 is "on" once something is chosen: scratch, a product in the brief, or an idea picked.
  const chosen = start === "scratch" || (start === "product" && products.length > 0) || (start === "idea" && !!(productIdea || planIdea));

  return (
    <div className="space-y-4">
      <StudioSteps current={chosen ? 2 : 1} />
      <HowItWorks running={runningCount} />
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <section aria-labelledby="studio-step-1" className={CARD_SECTION} data-slot="studio-step-1">
        <h2 id="studio-step-1" className="font-display text-base font-semibold">
          {M.start.title}
        </h2>
        <StartChoice value={start} onPick={pick} counts={{ products: storeProducts.data?.count ?? null, plan: planStatus === "ready" ? (plan.data?.ideas.length ?? 0) : null }} />
        {start === "product" && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted-foreground">{M.start.chosen(products.length)}</span>
            <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" onClick={() => setPending("changeProducts")}>
              {products.length === 0 ? M.start.chooseProducts : M.start.changeProducts}
            </Button>
          </div>
        )}
        {start === "idea" && (
          <div className="space-y-3">
            <IdeaSourceChips source={source} onPick={setPicked} products={status === "ready" ? visible.length : null} plan={planStatus === "ready" ? (plan.data?.ideas.length ?? 0) : null} />
            {source === "plan" ? (
              <PlanIdeasList q={plan} selectedId={ideaId} onPick={setIdeaId} />
            ) : (
              <ProductIdeasList q={ideas} visible={visible} selectedId={ideaId} onPick={setIdeaId} onNotNow={onNotNow} onScratch={() => pick("scratch")} />
            )}
          </div>
        )}
      </section>
      <section aria-labelledby="studio-step-2" className={CARD_SECTION} data-slot="studio-step-2">
        <h2 id="studio-step-2" className="font-display text-base font-semibold">
          {M.describe.title}
        </h2>
        {describe}
        {free}
      </section>

      <section aria-labelledby="studio-step-3" className="space-y-1 rounded-lg border border-dashed p-4" data-slot="studio-step-3">
        <h2 id="studio-step-3" className="font-display text-base font-semibold text-muted-foreground">
          {M.heart.title}
        </h2>
        {heartCreativeId ? <HeartStepPreviews creativeId={heartCreativeId} /> : <HeartStepNote />}
      </section>

      <section aria-labelledby="studio-step-4" className="space-y-2 rounded-lg border border-dashed p-4" data-slot="studio-step-4">
        <h2 id="studio-step-4" className="font-display text-base font-semibold text-muted-foreground">
          {M.final.title}
        </h2>
        <p className="text-sm text-muted-foreground">{M.final.text}</p>
        <Button asChild variant="outline" className="h-11">
          <Link href={STUDIO_PATHS.shortlist}>
            {M.final.go}
            {shortlistCount ? ` ${M.final.waiting(shortlistCount)}` : ""}
          </Link>
        </Button>
      </section>

      {productIdea && <AlreadyMade idea={productIdea} />}
      <SavedPlans />
      <RunningNow />
    </div>
  );
}
