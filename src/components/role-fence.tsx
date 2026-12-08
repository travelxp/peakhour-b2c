"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useRoleNote } from "@/hooks/use-role-abilities";

/**
 * Switches off every button and field inside it for a member whose role the api would refuse, and says why in one short line (FX-ROLES).
 * `needs` "edit": editor or above, else "Viewers can't {what}."; "manage": owner or admin, else "Only an owner or admin can {what}."
 * While the role is still loading, and outside the auth provider, it is enabled and silent (no flash). The api stays the authority.
 */
export function RoleFence({ needs, what, children, className, hideNote }: { needs: "edit" | "manage"; what: string; children: ReactNode; className?: string; hideNote?: boolean }) {
  const note = useRoleNote(needs, what);
  return (
    <fieldset disabled={note !== null} className={cn("m-0 min-w-0 border-0 p-0", className)}>
      {children}
      {note && !hideNote ? <p className="mt-1 text-micro text-muted-foreground">{note}</p> : null}
    </fieldset>
  );
}
