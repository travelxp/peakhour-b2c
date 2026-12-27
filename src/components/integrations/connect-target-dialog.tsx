"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Lock, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useOptionalAuth } from "@/providers/auth-provider";
import { CHOOSE_BUSINESS_FIRST, PLATFORM_ORG_WARNING, connectTargetNames, type ConnectTarget } from "@/lib/connect-target";

export type ConnectVerb = "Connect" | "Reconnect";

/** The active workspace, read from /me. */
export function useConnectTarget(): ConnectTarget {
  const auth = useOptionalAuth();
  return {
    businessName: auth?.business?.name ?? null,
    orgName: auth?.org?.name ?? null,
    platformOrg: auth?.org?.isPlatformOrg === true,
    // Without a provider (a bare render) there is nothing to say about it.
    businessPinned: auth ? Boolean(auth.business) : true,
  };
}

/**
 * The organization -> business list, with the workspace switcher's rules: a
 * workspace whose plan is not active (`planActive === false`) is shown locked
 * and is not switched into from here (the sidebar menu owns that purchase
 * path), and picking the active one does nothing. A switch re-reads /me, so
 * whoever renders this re-renders with the new names.
 */
export function WorkspacePicker({ onSwitched }: { onSwitched?: () => void } = {}) {
  const auth = useOptionalAuth();
  const [switching, setSwitching] = useState<string | null>(null);
  if (!auth) return null;
  const { org, orgs, business, businesses, switchOrg, switchBusiness } = auth;
  const otherOrgs = orgs.filter((o) => o._id !== org?._id);

  async function run(id: string, go: () => Promise<void>) {
    if (switching) return;
    setSwitching(id);
    try {
      await go();
      onSwitched?.();
    } catch {
      toast.error("Couldn't switch. Please try again.");
    } finally {
      setSwitching(null);
    }
  }

  const row = "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm disabled:opacity-60";
  return (
    <div className="space-y-2" data-testid="workspace-picker">
      <p className="text-xs text-muted-foreground">{org?.name ?? "Organization"}</p>
      {businesses.map((b) => {
        const isActive = b._id === business?._id;
        const isLocked = b.planActive === false;
        return (
          <button
            key={b._id}
            type="button"
            data-testid={`pick-business-${b._id}`}
            className={row}
            disabled={isLocked || isActive || switching !== null}
            onClick={() => void run(b._id, () => switchBusiness(b._id, { announce: true }))}
          >
            <span className="truncate">{b.name}</span>
            {isLocked ? (
              <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3.5" aria-hidden /> No plan
              </span>
            ) : switching === b._id ? (
              <Loader2 className="ml-auto size-4 animate-spin" aria-hidden />
            ) : isActive ? (
              <Check className="ml-auto size-4" aria-hidden />
            ) : null}
          </button>
        );
      })}
      {otherOrgs.length > 0 ? <p className="pt-1 text-xs text-muted-foreground">Other organizations</p> : null}
      {otherOrgs.map((o) => (
        <button
          key={o._id}
          type="button"
          data-testid={`pick-org-${o._id}`}
          className={row}
          disabled={switching !== null}
          onClick={() => void run(o._id, () => switchOrg(o._id, { announce: true }))}
        >
          <span className="truncate">{o.name}</span>
          {switching === o._id ? <Loader2 className="ml-auto size-4 animate-spin" aria-hidden /> : null}
        </button>
      ))}
    </div>
  );
}

/**
 * "Connect <Provider> to <Business> in <Organization>?" with the names in bold,
 * the platform-organization warning when it applies, and a "Switch business"
 * control the caller wires (the confirm dialog expands the picker in place).
 * Shared by the confirm dialog and the WhatsApp Embedded Signup card.
 */
export function ConnectTargetLine({
  providerName,
  target,
  onSwitch,
  verb = "Connect",
  question = true,
}: {
  providerName: string;
  target: ConnectTarget;
  /** Omitted for a Reconnect: a reconnect is tied to one row, so there is nothing to switch. */
  onSwitch?: () => void;
  verb?: ConnectVerb;
  /** "Connect X to Y in Z?" (a confirm) or the statement "Connecting X to Y in Z." */
  question?: boolean;
}) {
  const { business, org } = connectTargetNames(target);
  const lead = question ? verb : verb === "Connect" ? "Connecting" : "Reconnecting";
  return (
    <div className="space-y-2" data-testid="connect-target">
      <p data-testid="connect-target-line">
        {lead} {providerName} to <strong className="font-semibold text-foreground">{business}</strong> in{" "}
        <strong className="font-semibold text-foreground">{org}</strong>
        {question ? "?" : "."}{" "}
        {onSwitch ? (
          <button type="button" className="underline underline-offset-2" onClick={onSwitch}>
            Switch business
          </button>
        ) : null}
      </p>
      {target.businessPinned === false ? (
        <p data-testid="connect-target-choose" className="text-warning-on-tint">
          {CHOOSE_BUSINESS_FIRST}
        </p>
      ) : null}
      {target.platformOrg ? (
        <p role="alert" data-testid="connect-target-platform" className="flex items-start gap-2 text-warning-on-tint">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {PLATFORM_ORG_WARNING}
        </p>
      ) : null}
    </div>
  );
}

/** The picker on its own, for a surface with no dialog to expand it in (the WhatsApp inline line). */
export function WorkspacePickerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Switch business</DialogTitle>
          <DialogDescription>Everything you connect next goes to the business you pick here.</DialogDescription>
        </DialogHeader>
        <WorkspacePicker onSwitched={onClose} />
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The confirm step before leaving for a provider. Cancel stays on the page;
 * only the confirm button calls `onConfirm` (which is what navigates). "Switch
 * business" expands the organization -> business picker; a pick switches the
 * workspace and CANCELS this connect (the merchant presses Connect again on the
 * reloaded page), because no connect may continue across a switch: the page's
 * rows, acknowledgement and Meta purpose belong to the old business. A
 * Reconnect has no switch. Connect is disabled while no business is pinned.
 */
export function ConnectTargetDialog({
  open,
  providerName,
  onConfirm,
  onCancel,
  extra,
  verb = "Connect",
}: {
  open: boolean;
  providerName: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Provider-specific copy shown under the target line (for example the reconnect warning). */
  extra?: React.ReactNode;
  verb?: ConnectVerb;
}) {
  const target = useConnectTarget();
  const [picking, setPicking] = useState(false);
  // Pressing Connect closes the dialog too, and that close must not read as a cancel.
  const confirmed = useRef(false);
  useEffect(() => {
    if (open) confirmed.current = false;
  }, [open]);
  const cancel = () => {
    setPicking(false);
    onCancel();
  };
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (confirmed.current) {
          confirmed.current = false;
          setPicking(false);
          return;
        }
        cancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {verb} {providerName}?
          </AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <ConnectTargetLine providerName={providerName} target={target} verb={verb} onSwitch={verb === "Connect" ? () => setPicking((p) => !p) : undefined} />
              {picking && verb === "Connect" ? <WorkspacePicker onSwitched={cancel} /> : null}
              {extra ? <div>{extra}</div> : null}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={target.businessPinned === false}
            onClick={() => {
              confirmed.current = true;
              setPicking(false);
              onConfirm();
            }}
          >
            {verb}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
