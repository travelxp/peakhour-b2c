"use client";

/**
 * DC-2: the advertising declaration, asked for BEFORE a campaign form instead of refused after it.
 *
 * ★REUSES THE CARD, NOT A COPY OF IT. The card already owns every state (first declaration, superseded re-confirm, Meta
 * categories, countries), the consent wording and the save; this only puts it in a dialog and says what to do next.
 */

import { ShieldAlert } from "lucide-react";
import { AdvertisingDeclarationCard } from "@/components/ads/advertising-declaration-card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAdvertisingDeclarationStatus } from "@/hooks/use-advertising-declaration-status";
import {
  canDeclareForBusiness,
  declarationGateState,
  declarationNeedsConfirming,
  declarationWhyLine,
} from "@/lib/ads-declaration-gate";
import type { GrowthSettingsResponse } from "@/lib/api/growth";
import { useAuth } from "@/providers/auth-provider";

/** The active org's role for the signed-in member, or null when it is not known. */
export function useOrgRole(): string | null {
  const { org, orgs } = useAuth();
  return orgs?.find((o) => o._id === org?._id)?.role ?? null;
}

export function AdvertisingDeclarationDialog({
  open,
  onOpenChange,
  onDeclared,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the declaration is saved AND the api no longer says a create would be refused. */
  onDeclared?: () => void;
}) {
  const status = useAdvertisingDeclarationStatus({ enabled: open });
  const role = useOrgRole();
  const canDeclare = canDeclareForBusiness(role);
  const why = declarationWhyLine(status.state);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Confirm your advertising declaration</DialogTitle>
          <DialogDescription>
            {why ? `${why} ` : ""}Do this once and your campaign form opens straight after, so you never fill one in that would be refused.
          </DialogDescription>
        </DialogHeader>
        {canDeclare ? (
          <AdvertisingDeclarationCard
            onDeclared={(res: GrowthSettingsResponse) => {
              // The api's verdict on the saved record, not ours: a save can leave a question open (`incomplete`).
              if (declarationNeedsConfirming(declarationGateState(res.declarationStatus))) return;
              // ★NOT CLOSED HERE. A create gate passes its parent's close handler, and closing would end the whole create flow
              // (a promoted post included). The saved envelope flips the status, the gate's derived `open` goes false, and the
              // form takes this dialog's place. A caller that has no form to show (the refusal button) closes in `onDeclared`.
              onDeclared?.();
            }}
          />
        ) : (
          <div role="status" className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning-on-tint" />
            <p>Only an owner or an admin of this business can make the advertising declaration. Ask one of them to confirm it in Ad campaigns, then try again.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
