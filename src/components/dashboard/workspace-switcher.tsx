"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ChunkFailedDialog, chunkOr, warmChunk } from "@/lib/lazy-chunk";
import { toast } from "sonner";
import { Building2, Check, ChevronsUpDown, Loader2, Lock, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useEverOpened } from "@/hooks/use-ever-opened";
import { useAuth } from "@/providers/auth-provider";
import { cn } from "@/lib/utils";

// The three dialogs (add business, plan picker, plan limit) open only from this menu, so they are their own chunks (they are ~15 KB of the dashboard
// shell otherwise). The chunks are requested when the menu opens, which is before a click can land on them.
const loadAddBusinessDialog = () => import("@/components/upgrade/add-business-dialog").then((m) => m.AddBusinessDialog);
const loadPlanLimitDialog = () => import("@/components/upgrade/plan-limit-dialog").then((m) => m.PlanLimitDialog);
const PlanLimitDialog = dynamic(chunkOr(loadPlanLimitDialog, ChunkFailedDialog), { ssr: false });
const loadUpgradePlanDialog = () => import("@/components/upgrade/upgrade-plan-dialog").then((m) => m.UpgradePlanDialog);
const AddBusinessDialog = dynamic(chunkOr(loadAddBusinessDialog, ChunkFailedDialog), { ssr: false });
const UpgradePlanDialog = dynamic(chunkOr(loadUpgradePlanDialog, ChunkFailedDialog), { ssr: false });

/**
 * WorkspaceSwitcher — ONE business name with a dropdown, in the sidebar header.
 *
 * ★IT REPLACES TWO CONTROLS THAT SAID ALMOST THE SAME THING. The header used to
 * stack an OrgSwitcher over a BusinessSwitcher: the org name in body text and
 * the business name in muted 12px underneath it, which for a single-business
 * customer is one identity printed twice at two weights. Worse, for the common
 * case both were read-only <div>s, so the header carried two labels and no
 * affordance at all — the thing that looked like a control was not one, and the
 * thing that was a control looked like a caption.
 *
 * ★THE BUSINESS IS THE IDENTITY, NOT THE ORG. Every surface below this point is
 * business-scoped — the library, the calendar, the inbox, the ad accounts — and
 * the org is a billing container the owner never thinks in. So the business name
 * is what is printed, and switching org is folded into the same list as
 * "another workspace" rather than being its own concept to learn.
 *
 * ★AND A PLAN COVERS ONE BUSINESS. Picking a workspace the plan does not cover
 * does NOT switch and then degrade — that would put the user inside a workspace
 * where every pillar answers "upgrade" and leave them to work out why. It opens
 * the plan dialog and leaves them where they were. `planActive === false` is the
 * only locking condition; an absent field means covered, because the field is
 * newer than some deployed b2c builds and a missing value must never wall off
 * the only workspace a customer has.
 *
 * ★A PADLOCKED WORKSPACE IS BOUGHT AS ITSELF (P3.2). Billing sells to the
 * business signed in, so "see plans" from here sold to the workspace the user
 * was leaving, which already had its plan. The dialog's action now switches
 * into the padlocked one and opens the plan picker there, by the user's own
 * choice, and the dialog says so before they press it: picking the row never
 * switches, the action does. (A switch back when the picker closes unbought
 * was tried in review R1 and dropped in R2: the picker closes before it
 * reports a purchase, and can close while its payment is still open.)
 *
 * ★"ADD A BUSINESS" IS THE PURCHASE (P3.2, on P3.1b). Every business after the
 * first pays first (D12, D19), so the menu opens `AddBusinessDialog` (a name,
 * a plan, Pay) instead of onboarding, whose last step refused with a 402. An
 * org whose plan already covers another workspace (Enterprise, D16) is sent
 * to onboarding's add-another from the dialog.
 */
export function WorkspaceSwitcher({ variant = "sidebar" }: { variant?: "sidebar" | "header" } = {}) {
  const { org, orgs, business, businesses, switchOrg, switchBusiness } = useAuth();
  const [switching, setSwitching] = useState<string | null>(null);
  const [locked, setLocked] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  // The plan picker for a padlocked workspace, opened once it is switched in.
  const [choosingPlan, setChoosingPlan] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const addingMounted = useEverOpened(adding);
  const planMounted = useEverOpened(choosingPlan);
  const limitMounted = useEverOpened(locked !== null);
  async function chooseLockedPlan() {
    if (!locked || unlocking) return;
    warmChunk(loadUpgradePlanDialog);
    setUnlocking(true);
    try {
      await switchBusiness(locked.id);
      setLocked(null);
      setChoosingPlan(true);
    } catch {
      toast.error(`Couldn't switch to ${locked.name}. Please try again.`);
    } finally {
      setUnlocking(false);
    }
  }


  // Other orgs the user belongs to, as workspaces they can move to. Their
  // businesses aren't in /me (it only returns the ACTIVE org's), so these switch
  // org and let the provider's auto-resolve pin the business on arrival.
  const otherOrgs = orgs.filter((o) => o._id !== org?._id);
  const activeName = business?.name ?? org?.name ?? "Workspace";
  const canSwitch = businesses.length > 1 || otherOrgs.length > 0;

  async function pickBusiness(id: string, name: string, planActive: boolean | undefined) {
    if (id === business?._id || switching) return;
    // `!== false`, deliberately — see the docblock.
    if (planActive === false) {
      setLocked({ id, name });
      return;
    }
    setSwitching(id);
    try {
      await switchBusiness(id, { announce: true });
    } finally {
      setSwitching(null);
    }
  }

  async function pickOrg(id: string) {
    if (id === org?._id || switching) return;
    setSwitching(id);
    try {
      await switchOrg(id, { announce: true });
    } finally {
      setSwitching(null);
    }
  }

  /**
   * The visual block inside the button.
   *
   * ★ALWAYS A BUTTON, BECAUSE THERE IS ALWAYS SOMETHING TO PRESS: "Add a
   * business". A single-workspace customer used to get plain text here, so the
   * one way to add a second brand was hidden from exactly the customer who had
   * not added one yet (the Table Story report: a new store, and nowhere to put
   * it as its own workspace). The subtitle says which it is for.
   */
  const face = (
    <>
      <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground">
        {switching ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Building2 className="size-4" aria-hidden />
        )}
      </span>
      <span className="grid min-w-0 flex-1 text-left leading-tight">
        <span className="truncate text-sm font-semibold">{activeName}</span>
        <span className="truncate text-xs text-muted-foreground">
          {canSwitch ? "Switch workspace" : "Add a workspace"}
        </span>
      </span>
      <ChevronsUpDown className="ml-auto size-4 opacity-60" aria-hidden />
    </>
  );

  const header = variant === "header";
  const trigger = header ? (
    // The header chip (Console redesign): the business name and a caret, one line, never wider than a phone bar can spare.
    <button
      type="button"
      className="inline-flex max-w-[14rem] items-center gap-1.5 rounded-lg border bg-background px-2.5 py-1 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-[state=open]:bg-muted"
      aria-label={`Business: ${activeName}. Switch business`}
    >
      {switching ? <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden /> : <Building2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
      <span className="truncate">{activeName}</span>
      <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
    </button>
  ) : (
    <SidebarMenuButton
      size="lg"
      className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
    >
      {face}
    </SidebarMenuButton>
  );
  const Wrap = header ? "div" : SidebarMenu;
  const Item = header ? "div" : SidebarMenuItem;

  return (
    <Wrap>
      <Item>
        <DropdownMenu
          onOpenChange={(next) => {
            if (!next) return;
            warmChunk(loadAddBusinessDialog);
            warmChunk(loadUpgradePlanDialog);
            warmChunk(loadPlanLimitDialog);
          }}
        >
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          <DropdownMenuContent
            align={header ? "end" : "start"}
            side="bottom"
            sideOffset={4}
            className="w-(--radix-dropdown-menu-trigger-width) min-w-60 rounded-lg"
          >
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
              Everything in Peakhour is scoped to this workspace
            </DropdownMenuLabel>
            {businesses.map((b) => {
              const isActive = b._id === business?._id;
              const isLocked = b.planActive === false;
              return (
                <DropdownMenuItem
                  key={b._id}
                  // Radix closes the menu on select by default. A locked row
                  // must not: it opens a dialog, and closing the menu first
                  // would make the dialog appear from nowhere.
                  onSelect={(e) => {
                    if (isLocked) e.preventDefault();
                    void pickBusiness(b._id, b.name, b.planActive);
                  }}
                  className="gap-2"
                >
                  <span className={cn("truncate", isLocked && "text-muted-foreground")}>
                    {b.name}
                  </span>
                  {isLocked ? (
                    <Lock className="ml-auto size-3.5 shrink-0 text-brand-label" aria-hidden />
                  ) : isActive ? (
                    <Check className="ml-auto size-4 shrink-0" aria-hidden />
                  ) : null}
                </DropdownMenuItem>
              );
            })}

            {otherOrgs.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Other workspaces
                </DropdownMenuLabel>
                {otherOrgs.map((o) => (
                  <DropdownMenuItem
                    key={o._id}
                    onSelect={() => void pickOrg(o._id)}
                    className="gap-2"
                  >
                    <span className="truncate">{o.name}</span>
                    <span className="ml-auto shrink-0 text-xs capitalize text-muted-foreground">
                      {o.role}
                    </span>
                  </DropdownMenuItem>
                ))}
              </>
            )}

            <DropdownMenuSeparator />
            <DropdownMenuItem
              // As the locked row: the menu stays open under the dialog
              // rather than the dialog appearing from nowhere.
              onSelect={(e) => {
                e.preventDefault();
                setAdding(true);
              }}
              className="gap-2 text-muted-foreground"
            >
              <Plus className="size-4" aria-hidden />
              Add a business
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Item>

      {limitMounted && (
        <PlanLimitDialog
          open={locked !== null}
          // Not while the switch is in flight: it would land after the user
          // said "Not now" and open the picker uninvited (review R1).
          onOpenChange={(next) => !next && !unlocking && setLocked(null)}
          title={`${locked?.name ?? "That workspace"} has no plan`}
          description={`Each business has its own plan, chosen from inside it. This switches you to ${locked?.name ?? "it"} and opens its plans; you can switch back from this menu any time.`}
          benefit="Each business gets its own content library, calendar, audiences, connected channels and reporting. Nothing is shared between them."
          ctaLabel={unlocking ? "Switching…" : "Switch and choose a plan"}
          onCta={() => void chooseLockedPlan()}
          ctaBusy={unlocking}
        />

      )}

      {planMounted && <UpgradePlanDialog open={choosingPlan} onOpenChange={setChoosingPlan} />}

      {/* `another=1`: the add-business page is also first-run onboarding,
          which sends an onboarded org home. */}
      {addingMounted && (
        <AddBusinessDialog
          open={adding}
          onOpenChange={setAdding}
          freePathHref="/onboarding/add-business?another=1"
        />
      )}
    </Wrap>
  );
}
