"use client";

import type React from "react";
import { TriangleAlert } from "lucide-react";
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
import { useOptionalAuth } from "@/providers/auth-provider";
import {
  OPEN_WORKSPACE_SWITCHER_EVENT,
  PLATFORM_ORG_WARNING,
  connectTargetNames,
  type ConnectTarget,
} from "@/lib/connect-target";

/** The active workspace, read from /me. */
export function useConnectTarget(): ConnectTarget {
  const auth = useOptionalAuth();
  return {
    businessName: auth?.business?.name ?? null,
    orgName: auth?.org?.name ?? null,
    platformOrg: auth?.org?.isPlatformOrg === true,
  };
}

export function openWorkspaceSwitcher() {
  window.dispatchEvent(new Event(OPEN_WORKSPACE_SWITCHER_EVENT));
}

/**
 * "Connect <Provider> to <Business> in <Organization>?" with the names in bold,
 * the platform-organization warning when it applies, and a "Switch business"
 * link. One component for every connect: the confirm dialog below wraps it, and
 * the WhatsApp Embedded Signup card (which has no redirect to confirm before)
 * shows it inline above its button.
 */
export function ConnectTargetLine({
  providerName,
  target,
  onSwitch,
  question = true,
}: {
  providerName: string;
  target: ConnectTarget;
  /** Called before the switcher opens (a dialog closes itself here). */
  onSwitch?: () => void;
  /** "Connect X to Y in Z?" (a confirm) or the statement "Connecting X to Y in Z." */
  question?: boolean;
}) {
  const { business, org } = connectTargetNames(target);
  return (
    <div className="space-y-2" data-testid="connect-target">
      <p data-testid="connect-target-line">
        {question ? "Connect" : "Connecting"} {providerName} to <strong className="font-semibold text-foreground">{business}</strong> in{" "}
        <strong className="font-semibold text-foreground">{org}</strong>
        {question ? "?" : "."}{" "}
        <button
          type="button"
          className="underline underline-offset-2"
          onClick={() => {
            onSwitch?.();
            openWorkspaceSwitcher();
          }}
        >
          Switch business
        </button>
      </p>
      {target.platformOrg ? (
        <p role="alert" data-testid="connect-target-platform" className="flex items-start gap-2 text-warning-on-tint">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {PLATFORM_ORG_WARNING}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The confirm step before leaving for a provider. Cancel stays on the page;
 * only Connect calls `onConfirm` (which is what navigates).
 */
export function ConnectTargetDialog({
  open,
  providerName,
  onConfirm,
  onCancel,
  extra,
  confirmLabel = "Connect",
}: {
  open: boolean;
  providerName: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Provider-specific copy shown under the target line (for example the reconnect warning). */
  extra?: React.ReactNode;
  confirmLabel?: string;
}) {
  const target = useConnectTarget();
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Connect {providerName}?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <ConnectTargetLine providerName={providerName} target={target} onSwitch={onCancel} />
              {extra ? <div>{extra}</div> : null}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
