"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useAuth } from "@/providers/auth-provider";
import { SessionProviders } from "@/providers/session-providers";

import {
  Sidebar,
  SidebarFooter,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
} from "@/components/ui/sidebar";
import { PeakhourMark, PeakhourWordmark } from "@/components/shared/peakhour-logo";
import { TrialExpiryBanner } from "@/components/dashboard/trial-expiry-banner";
import { useLookState } from "@/hooks/use-look-state";
import { PauseStrip } from "@/components/dashboard/pause-strip";
import { CreditCapBanner } from "@/components/dashboard/credits-cap-banner";
import { CommandMenu } from "@/components/molecules/command-menu";
import { SidebarNav } from "@/components/dashboard/sidebar-nav";
import { ConsoleHeader } from "@/components/dashboard/console-header";
import { AskContextProvider } from "@/providers/ask-context-provider";
import { BusinessZoneBanner, BusinessZoneProvider } from "@/providers/business-zone-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { Fragment, useEffect } from "react";
import { useNumberLocale } from "@/hooks/use-number-locale";
import { useQueryClient } from "@tanstack/react-query";
import { chunkOrNothing } from "@/lib/lazy-chunk";
import { useIsMobile } from "@/hooks/use-mobile";
import { isLooking } from "@/lib/support-look";
import { HOME_ROUTE } from "@/lib/nav-home";
import { mandateStateOf } from "@/lib/growth-v2-nav";
import { forgetPendingPlan } from "@/lib/growth-v2-pending";
import { crumbFor, navGroupsFor, STUDIO_FEATURE } from "@/lib/dashboard-nav";
import { MobileTabBar } from "@/components/dashboard/mobile-tab-bar";
import { SignInLink } from "@/components/dashboard/signed-out-link";
import { useGrowthV2RulesForShell } from "@/lib/growth-v2-rules-shell";
import { useNavIntent } from "@/hooks/use-nav-intent";

// Client-only widgets that are not needed for first paint. Each is its own
// chunk, fetched after hydration, so the dashboard's shared first-load JS does
// not carry them (AI SDK, upload machinery, Stripe-adjacent dialogs). They
// render nothing until loaded, so layout does not shift.
// "See as merchant" (Peakhour support looking): loaded in that tab alone. ★A failed load shows nothing, never the page unrecorded.
const lookShell = () => import("@/components/support-look/look-shell");
const LookBar = dynamic(chunkOrNothing(() => lookShell().then((m) => m.LookBar)), { ssr: false });
const LookOver = dynamic(chunkOrNothing(() => lookShell().then((m) => m.LookOver)), { ssr: false });
const LookPage = dynamic(chunkOrNothing<{ children: React.ReactNode }>(() => lookShell().then((m) => m.LookPage)), { ssr: false });
// DC-2: the declaration banner pulls the declaration dialog, the ads-channel helpers and the gate into the layout's import path; it needs a query before it shows anything, so it loads after first paint (FX-1b).
const AdvertisingDeclarationBanner = dynamic(
  () => import("@/components/dashboard/advertising-declaration-banner").then((m) => m.AdvertisingDeclarationBanner),
  { ssr: false },
);
// The Ask panel pulls the AI SDK and the conversation UI; it only opens on the header box or Cmd+K (openAsk() in lib/dashboard-events is a window event, so nothing needs the panel's code until it is used), so it loads after first paint.
const AskLauncher = dynamic(
  () => import("@/components/ask/ask-launcher").then((m) => m.AskLauncher),
  { ssr: false },
);
// The page agent (Ask acts on the page): one ui-sdk bridge, made after first paint, and the dialog that asks the person before anything that spends or starts.
const PageAgentHost = dynamic(
  () => import("@/components/ask/page-agent-host").then((m) => m.PageAgentHost),
  { ssr: false },
);
const AddSpaceDialog = dynamic(
  () => import("@/components/media/add-space-dialog").then((m) => m.AddSpaceDialog),
  { ssr: false },
);
const UploadTrayHost = dynamic(
  () => import("@/components/drive/upload-tray").then((m) => m.UploadTrayHost),
  { ssr: false },
);
// The sidebar's storage meter draws nothing until its query answers, so its code (storage copy, the meter) loads after first paint. The shell starts the same query below, so the request runs while the chunk downloads. A chunk that cannot load renders nothing (chunkOrNothing).
const SidebarStorageMeter = dynamic(
  chunkOrNothing(() => import("@/components/dashboard/sidebar-storage-meter").then((m) => m.SidebarStorageMeter)),
  { ssr: false },
);
// Studio's ready toast: the Studio hooks and copy are only fetched after first paint.
const StudioReadyToaster = dynamic(
  () => import("@/components/studio/studio-strip").then((m) => m.StudioReadyToaster),
  { ssr: false },
);

// The navigation itself (groups, pillars, sub-links, their words and counts) lives in @/lib/dashboard-nav and @/lib/nav-copy, and is
// drawn by @/components/dashboard/sidebar-nav, so the sidebar, the mobile bar, the command menu and the tests read one list.

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProviders>
      <DashboardShell>{children}</DashboardShell>
    </SessionProviders>
  );
}

/**
 * First-paint structure while auth resolves: sidebar rail, header bar and
 * content blocks, so the screen is never blank and nothing jumps when the
 * real shell mounts (same 14-rem-ish rail, h-14 header, p-6 content inset).
 */
function DashboardShellSkeleton() {
  return (
    <div
      className="flex h-svh w-full"
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard"
    >
      <aside aria-label="Workspace" className="hidden w-64 shrink-0 flex-col gap-4 border-r p-3 md:flex">
        <div className="flex items-center gap-2">
          <Skeleton className="size-8 rounded-md" />
          <Skeleton className="h-5 w-28" />
        </div>
        <Skeleton className="h-9 w-full" />
        <div className="space-y-2 pt-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
        <Skeleton className="mt-auto h-12 w-full" />
      </aside>
      {/* The one main landmark while auth resolves, header inside it like the real shell (SidebarInset is the main there). */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <Skeleton className="size-7 rounded-md" />
          <div className="ml-auto flex items-center gap-3">
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="size-7 rounded-full" />
          </div>
        </header>
        <div className="space-y-6 p-4 md:p-6">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-24 w-full" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        </div>
      </main>
    </div>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isLoading, isAuthenticated, entitlements, business } = useAuth();
  // The number locale is module state: pages that format numbers but never read auth re-render only if the page area remounts on a change (review round 2; rare: a settings change or a late /me).
  const numberLocaleKey = useNumberLocale();
  // Whether a mandate exists decides whether Growth shows First run. The same
  // query feeds the Rules screen, so this is one request, not two.
  const rules = useGrowthV2RulesForShell();
  // Hover/focus/touch on a nav link warms its route code and first query; the
  // links are prefetch={false} so ~40 of them do not prefetch on every load.
  const intentProps = useNavIntent();
  const mandateState = mandateStateOf(rules.data);
  const navGroups = navGroupsFor(mandateState);
  const crumb = crumbFor(pathname ?? "", navGroups);
  // GM-2: once the api reports a plan, the remembered "plan sent, waiting for WhatsApp" is finished.
  const planBusinessId = business?._id;
  // Same key and function as the sidebar storage meter's query, started now so it is not waiting on the meter's chunk.
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  useEffect(() => {
    // The meter shows on desktop only (on a phone it sits inside the drawer), so a phone does not ask for it up front.
    if (!isAuthenticated || isMobile || !planBusinessId || isLooking()) return;
    void queryClient.prefetchQuery({
      queryKey: ["storage-usage"],
      queryFn: async () => (await import("@/lib/api/media")).getStorageUsage(),
      staleTime: 60_000,
    });
  }, [isAuthenticated, isMobile, planBusinessId, queryClient]);
  useEffect(() => {
    if (mandateState === "present") forgetPendingPlan(planBusinessId);
  }, [mandateState, planBusinessId]);
  const look = useLookState();
  const looking = look.phase !== "off";
  if (look.phase === "over") return <LookOver />;
  if (isLoading) {
    return <DashboardShellSkeleton />;
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">
            Please sign in to continue.
          </p>
          <SignInLink />
        </div>
      </div>
    );
  }

  return (
    <BusinessZoneProvider>
    <AskContextProvider>
    {/* `h-svh` is load-bearing, and it is what makes the `overflow-auto`
        further down actually mean something. SidebarProvider ships
        `min-h-svh` — a MINIMUM, so the wrapper grows with its content and the
        shell has never had a definite height. A `flex: 1 1 0%` item still
        contributes its max-content flex fraction to the container's intrinsic
        size (Flexbox §9.9.1), so the content area below stretched with the
        page, its `overflow-auto` never engaged, and the document scrolled
        instead. That is also why /dashboard/ask's `calc()` was the only thing
        holding it in: percentage/flex heights had nothing definite to resolve
        against.

        Scoped here rather than in components/ui/sidebar.tsx because /cms
        shares that primitive and should keep document scrolling for now.
        Net effect: the header row stays put while the page scrolls under it.
        (No `min-h-0` needed on SidebarInset — it is a flex item in a ROW
        container, and automatic minimum size only applies on the main axis,
        so its cross-axis `min-height: auto` already resolves to 0.)

        `svh` not `dvh`: the small viewport height is the one that assumes
        mobile browser chrome is fully EXPANDED, so the shell can never be
        taller than what is actually visible — worst case it leaves a strip
        at the bottom once the URL bar retracts, where `dvh` would instead
        resize the scroll container mid-scroll. It also matches the unit
        SidebarProvider already chose for its `min-h-`.

        Radix's scroll lock still holds: react-remove-scroll blocks wheel and
        touchmove outside the modal subtree rather than relying only on
        `body { overflow: hidden }`, so moving the scroller off the document
        does not let the background scroll behind a Dialog or Sheet. */}
    <SidebarProvider className="h-svh">
      {/* The ONE "Add space" dialog: opened by the storage meter and by a 402 on an upload, on any dashboard page. */}
      <AddSpaceDialog />
      <Sidebar collapsible="icon" variant="sidebar">
        {/* The sidebar is a complementary landmark (ui/sidebar.tsx renders bare
            divs, so the landmark is ours), with the nav groups as a labelled
            navigation inside it. Same box model as the primitive inner div so
            the flex column, the rail and the scroll area behave as before. */}
        <aside aria-label="Workspace" className="flex h-full min-h-0 w-full flex-col">
        {/* ── Header: brand block + workspace ────────────────── */}
        {/* ★MARK IN ONE COLUMN, NAME OVER DESCRIPTION IN THE OTHER — the shape
            the shell always had, finally with the real artwork in it. It shipped
            for a long time as a hand-rolled "P" square labelled "Peakhour / AI
            Marketing" while the marketing header two clicks away used the actual
            mark.

            ★AND THE NAME IS THE WORDMARK ARTWORK, `PeakhourWordmark`: the
            letters alone, so the mark is not drawn twice (the full lockup
            beside the disc drew it twice once). It is never the name set in a
            font: owner rule 2026-11-15, enforced by brand-guard.test.ts. The
            wordmark is inline SVG in `currentColor`, so it recolours per theme
            with no `dark:invert`.

            ★The disc is its own asset rather than the lockup scaled down,
            because they are different artwork: the lockup draws the mark as
            outline strokes — legible at 32px inside a 200px lockup, a grey
            smudge once it is the only thing in a 32px box — and the disc is the
            solid cut that survives rail size. It is the one element present in
            BOTH states, which is why it is not duplicated by anything.

            🚫THE DESCRIPTOR IS A DESCRIPTOR, NOT A SLOGAN, and the slot decides
            that. It is on screen every visit, and a brand line at that
            frequency stops registering inside a fortnight — so its job is to
            say what the product IS to someone who does not know yet. "Every
            hour is Peakhour" is the better LINE, and it lives on the onboarding
            payoff where it is read once and something has just been achieved.

            "AI Marketing" was too narrow for the job: Commerce, Presence, Inbox
            and Insights are all shipped pillars, and a nav promising marketing
            while listing a storefront undersells itself in its own chrome.

            ⚠️LENGTH IS A HARD CONSTRAINT HERE, not a preference. An earlier
            attempt used a 39-character positioning statement, which ran past
            the rail and truncated to "Your Smart Autonomous Bus…". The text
            column is about 224px — roughly 40 characters at 11px with ZERO
            margin — so anything near that breaks on a larger OS font, a
            narrower rail or a translation. */}
        <SidebarHeader className="gap-2">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild className="hover:bg-transparent">
                <Link href={HOME_ROUTE} prefetch={false} {...intentProps(HOME_ROUTE)}>
                  {/* ★TWO COLUMNS: THE MARK, THEN THE NAME OVER ITS DESCRIPTION.
                      The mark is present in BOTH states — it is the one element
                      that survives the collapse — so it is not duplicated the
                      way the lockup duplicated it. */}
                  <PeakhourMark className="size-8 shrink-0 group-data-[collapsible=icon]:size-6" priority />
                  <span className="grid min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                    <PeakhourWordmark className="h-auto max-h-[0.95rem] w-full max-w-[6.75rem] shrink self-start" />
                    <span className="truncate text-xs leading-tight text-muted-foreground">
                      Your AI business engine.
                    </span>
                  </span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        {/* ── Navigation: four groups, sub-items for the active pillar only ── */}
        <SidebarNav look={look.phase === "on" ? look.info : undefined} groups={navGroups} pathname={pathname ?? ""} features={entitlements?.features} intentProps={intentProps} />

        {/* ── Footer: storage meter. The account chip lives in the header now. ── */}
        <SidebarFooter>
          {!looking && <SidebarStorageMeter />}
        </SidebarFooter>
        </aside>

        <SidebarRail />
      </Sidebar>

      {/* ── Cmd+K Command Menu ─────────────────────────────── */}
      {/* Ask and uploads are closed while Peakhour support looks. */}
      {!looking && (
        <>
          <CommandMenu />
          <AskLauncher />
          <PageAgentHost />
          <UploadTrayHost />
        </>
      )}

      {/* ── Main Content ──────────────────────────────────── */}
      <SidebarInset className="min-w-0">
        {looking && <LookBar />}
        <ConsoleHeader crumb={crumb} />
        <PauseStrip />
        {/* The shell is the SINGLE owner of dashboard page padding — routes
            must not re-declare `p-*` on their root (see
            @/components/dashboard/page-shell). Steps down to 16px on mobile:
            at 375px a flat 24px inset costs 13% of the screen width before a
            card's own 24px padding is even applied. */}
        {/* This is the app's scroll container (see the `h-svh` note above).
            `flex flex-col` so a route can opt into filling the viewport
            (<PageShell fill>) without hard-coding what the chrome costs —
            which is 104px here (header 56 + this padding 48; the banner slot
            contributes 0 in the common case because it is `empty:hidden`).

            Ordinary pages are unaffected by the flex change: a block child of
            a column flex container keeps `min-height: auto`, whose automatic
            minimum size is its content height, so nothing shrinks below its
            content and long pages scroll here rather than being squashed.

            `scroll-pt-*` is required, not decoration. Next's
            ScrollAndFocusHandler tries `document.documentElement.scrollTop = 0`
            on navigation and falls back to `scrollIntoView()` when that does
            not move anything — and now that the document does not scroll, it
            ALWAYS falls back. `scrollIntoView` aligns to the scrollport's
            padding-box edge, so without a matching scroll-padding every
            sidebar navigation from a scrolled position parked the page's
            first element flush against the header, eating this inset. */}
        {/* `relative`: an absolute child (every `sr-only` label) must be placed inside this scroller. Without it the label is
            placed against SidebarInset, is not clipped here, and makes the document itself scroll as well. */}
        <div className="relative flex min-w-0 flex-1 flex-col overflow-auto scroll-pt-4 sm:scroll-pt-6" data-slot="dashboard-scroll">
          {/* The padding lives on this inner column, not on the scroller, so a sticky tab strip (components/console/tabs-strip)
              sticks flush at the top of the scroll area instead of leaving the page's padding showing above it. */}
          {/* ★A `<PageShell fill>` page (Ask) needs this column to take the scroller's height, not its own content's: with min-height auto it grew to the
              content, the page scrolled in this container, and the chat's own scroll area (stickToEnd) never overflowed, so a streaming answer was never followed
              (owner retest 2026-12-23; measured on dev: chat 384 -> 856 px tall while the container scrolled). Other pages keep min-height auto, as the note above says. */}
          <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-6 has-[[data-slot=page-shell][data-fill]]:min-h-0">
          {/* Banner slot — sits above the route content. Trial-expiry shows
              only inside the final 3 days of a trial; the credit-cap banner
              only once usage crosses its cap. Both render nothing otherwise
              (no trial, plenty of days left, unlimited, dismissed).

              `empty:hidden` matters: both children return null in the common
              case, but the wrapper's own margin still applied, pushing every
              page in the app down 16px for a band that rendered nothing.
              (`:empty` ignores comment nodes, so React's null renders match.
              It is NOT relaxed about whitespace in any shipping browser
              though — adding a bare string or `{" "}` between these children
              silently brings the dead 16px back.)

              On the `mx-auto max-w-360` cap — be precise about what it does,
              because it is easy to overstate. It does NOT centre-align the
              banner with the content: an `mx-auto` block and a full-width
              block already share a centre axis, so that was never the
              problem. What it does is stop the banner running WIDER than the
              widest <PageShell> tier (max-w-360 here == `wide` there, keep
              them in sync). That only binds past a ~1744px viewport with the
              sidebar expanded, so on a 1280 or 1440 monitor this is a no-op —
              it is ultrawide insurance, nothing more. A banner still has no
              shared left edge with a `narrow` (768px) or `standard` (1152px)
              page. The real fix is to move this slot inside PageShell so it
              inherits that page's own measure, which is only possible once
              every route has been migrated onto it. */}
          <div className="mx-auto mb-4 flex w-full max-w-360 flex-col gap-2 empty:hidden sm:mb-6">
            <BusinessZoneBanner />
            <TrialExpiryBanner />
            <CreditCapBanner />
            <AdvertisingDeclarationBanner />
          </div>
          <Fragment key={numberLocaleKey}>
            {looking ? <LookPage>{children}</LookPage> : children}
          </Fragment>
          {/* Room for the fixed bottom bar (h-14 plus the home-indicator inset), so the last card's actions clear it. */}
          <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))] shrink-0 md:hidden" />
          </div>
        </div>
      </SidebarInset>

      {entitlements?.features?.includes(STUDIO_FEATURE) && <StudioReadyToaster />}

      <MobileTabBar
        pathname={pathname ?? ""}
        intentProps={intentProps}
      />

    </SidebarProvider>
    </AskContextProvider>
    </BusinessZoneProvider>
  );
}
