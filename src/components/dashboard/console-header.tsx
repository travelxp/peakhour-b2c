"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeftRight, Bell, CircleHelp, LogOut, Settings, Sparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { BalanceChip } from "@/components/dashboard/balance-chip";
import { RaiseTicketHost } from "@/components/support/raise-ticket-host";
import { WorkspaceSwitcher } from "@/components/dashboard/workspace-switcher";
import { UserAvatar } from "@/components/dashboard/user-avatar";
import { useDoNext } from "@/hooks/use-do-next";
import { useDashboardOrg } from "@/hooks/use-dashboard-org";
import { useAuth } from "@/providers/auth-provider";
import { HOME_ROUTE } from "@/lib/nav-home";
import { needsYouAria, needsYouCount, needsYouLabel } from "@/lib/needs-you-label";
import { openCommandMenu, openFeedback } from "@/lib/dashboard-events";
import { activeBusiness, planDisplayName, planState, upgradeCta } from "@/lib/plan-status";
import { cn } from "@/lib/utils";

/**
 * Header crumb: `Pillar › Page`, the last part bold (MAP A3). One part is just the pillar. Text only: the page's own title is
 * the h1 below, so this is a location, not a heading.
 */
export function HeaderCrumb({ parts, className }: { parts: string[]; className?: string }) {
  if (parts.length === 0) return null;
  return (
    <nav aria-label="You are here" className={cn("min-w-0 truncate text-sm text-muted-foreground", className)}>
      {parts.map((p, i) => {
        const last = i === parts.length - 1;
        return (
          <span key={`${p}-${i}`}>
            {i > 0 && (
              <span aria-hidden className="px-1.5">
                ›
              </span>
            )}
            <span className={last ? "font-semibold text-foreground" : undefined} aria-current={last ? "page" : undefined}>
              {p}
            </span>
          </span>
        );
      })}
    </nav>
  );
}

/** "Ask or go to…" with its shortcut. Opens the command menu, which holds Ask Peakhour and every page; Cmd or Ctrl + K does the same. */
export function AskBox({ compact = false, className }: { compact?: boolean; className?: string }) {
  // The shortcut label depends on the platform: nothing on the server, the real label on the client (no hydration mismatch).
  const shortcut = useSyncExternalStore(
    () => () => {},
    () => (/Mac|iPhone|iPad/i.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => null,
  );
  if (compact) {
    return (
      <button
        type="button"
        onClick={openCommandMenu}
        aria-label="Ask Peakhour or go to a page"
        className={cn("inline-flex size-9 items-center justify-center rounded-lg border bg-background text-brand-label hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring", className)}
      >
        <Sparkles className="size-4" aria-hidden />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={openCommandMenu}
      aria-label="Ask Peakhour or go to a page"
      aria-keyshortcuts="Control+K Meta+K"
      className={cn(
        "inline-flex min-w-60 items-center gap-2 rounded-lg border bg-muted/50 py-1.5 pl-2.5 pr-2 text-sm text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      <Sparkles className="size-4 text-brand-label" aria-hidden />
      <span>Ask or go to…</span>
      {shortcut && <kbd className="ml-auto rounded border border-b-2 bg-background px-1 font-mono text-micro">{shortcut}</kbd>}
    </button>
  );
}

/**
 * "Help": opens Raise a ticket from any page (icon and word from md up, the icon alone below md). The dialog itself loads on the first press.
 */
export function HelpButton({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={() => openFeedback()}
      aria-label="Help: raise a ticket or ask"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg border bg-background text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring",
        compact ? "size-9" : "h-9 px-2.5",
        className,
      )}
    >
      <CircleHelp className="size-4" aria-hidden />
      {!compact && <span>Help</span>}
    </button>
  );
}

/**
 * "Needs you · N": a dark pill linking Home. Always visible, at every width: 0 reads "Needs you · 0", an unreadable count reads
 * "Needs you · ?" (a failed read is never a zero). `compact` is the phone bar's bell and number.
 */
export function NeedsYouPill({ compact = false, className }: { compact?: boolean; className?: string }) {
  // The same list Home's Do next shows (class c and a, visible), so the number and the list cannot disagree.
  const { total, status } = useDoNext("home");
  const label = needsYouLabel(total, status);
  const count = needsYouCount(total, status);
  return (
    <Link
      href={HOME_ROUTE}
      aria-label={needsYouAria(total, status)}
      title={needsYouAria(total, status)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
    >
      {compact ? (
        <>
          <Bell className="size-4" aria-hidden />
          <span className="tabular-nums" aria-hidden>
            {count ?? "…"}
          </span>
        </>
      ) : (
        <span aria-hidden>{label}</span>
      )}
    </Link>
  );
}

/** The plan line in the account menu: the subscription, and the trial's days when it is on one. Words from lib/plan-status. */
function AccountSubscription() {
  const { data: summary } = useDashboardOrg();
  const { entitlements, business } = useAuth();
  const active = activeBusiness(entitlements, business);
  const state = planState(summary, active);
  if (state === null) return null;
  const label = planDisplayName(summary, active);
  const trialDays = state === "trial" ? (summary?.subscription?.trialDaysRemaining ?? 0) : 0;
  const cta = upgradeCta(summary, active);
  return (
    <>
      <DropdownMenuLabel className="space-y-0.5 py-1.5 font-normal">
        <span className="block text-micro text-muted-foreground">Subscription</span>
        <span className="block text-sm font-medium">{label}</span>
        {trialDays > 0 && <span className="block text-micro text-muted-foreground">{trialDays === 1 ? "1 day" : `${trialDays} days`} left in your trial</span>}
      </DropdownMenuLabel>
      {cta && (
        <DropdownMenuItem asChild>
          <Link href="/dashboard/settings/billing" title={cta.title}>
            {cta.label}
          </Link>
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
    </>
  );
}

/** The account chip: the avatar, and a menu holding the subscription and trial, Settings, CMS (staff) and sign out. */
export function AccountChip() {
  const { user, org, logout } = useAuth();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account: ${user?.name || user?.email || "you"}`}
          className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <UserAvatar className="size-8" glyphClassName="text-xs" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6} className="min-w-60 rounded-lg">
        <div className="flex items-center gap-2 px-2 py-1.5 text-left text-sm">
          <UserAvatar className="size-8" glyphClassName="text-xs" />
          <div className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate text-sm font-semibold">{user?.name || "User"}</span>
            <span className="truncate text-micro text-muted-foreground">{user?.email}</span>
            {org?.name && <span className="truncate text-micro text-muted-foreground">{org.name}</span>}
          </div>
        </div>
        <DropdownMenuSeparator />
        <AccountSubscription />
        <DropdownMenuItem asChild>
          <Link href="/dashboard/settings">
            <Settings className="mr-2 size-4" aria-hidden />
            Settings
          </Link>
        </DropdownMenuItem>
        {user?.cmsUser && (
          <DropdownMenuItem asChild>
            <Link href="/cms/overview">
              <ArrowLeftRight className="mr-2 size-4" aria-hidden />
              Switch to CMS
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout()}>
          <LogOut className="mr-2 size-4" aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The Console header (MAP A3, A1).
 *
 * From md up, one row: sidebar toggle, crumb, then Ask or go to… (Cmd or Ctrl + K), Needs you · N, the Peaks balance, the
 * business switcher, Help and the account chip. Below md, two rows: the page title and the account chip, then a bar with
 * Ask, Needs you and the balance as icons with numbers, plus the business switcher. Needs you and the balance are on screen at
 * every width. `crumb` comes from `crumbFor`.
 */
export function ConsoleHeader({ crumb }: { crumb: string[] }) {
  const title = crumb[crumb.length - 1];
  return (
    <header className="shrink-0 border-b bg-background">
      <div className="flex h-14 items-center gap-2 px-4">
        <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
        <HeaderCrumb parts={crumb} className="hidden md:block" />
        {title && <p className="min-w-0 truncate font-display text-base font-semibold md:hidden">{title}</p>}
        <div className="ml-auto flex items-center gap-2">
          <AskBox className="hidden md:inline-flex" />
          <HelpButton className="hidden md:inline-flex" />
          <NeedsYouPill className="hidden md:inline-flex" />
          <div className="hidden md:block">
            <BalanceChip />
          </div>
          <div className="hidden md:block">
            <WorkspaceSwitcher variant="header" />
          </div>
          {/* Mounted once: it opens from Help, the Support page and every "Report this". */}
          <RaiseTicketHost />
          <AccountChip />
        </div>
      </div>
      <div className="flex items-center gap-2 border-t px-4 py-2 md:hidden" data-slot="mobile-bar">
        <AskBox compact />
        <HelpButton compact />
        <NeedsYouPill compact />
        <BalanceChip compact />
        <div className="ml-auto min-w-0">
          <WorkspaceSwitcher variant="header" />
        </div>
      </div>
    </header>
  );
}
