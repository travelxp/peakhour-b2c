"use client";

import { useAuth } from "@/providers/auth-provider";
import { canActOnPrices, canDecidePrices } from "@/lib/commerce-decide";

/**
 * OA5-1: what the signed-in role may do with live prices. `canDecide`: start a test, approve, ship (owner or admin). `canAct`: the safety
 * actions, undo and dismiss (editor or above). ★WHILE THE ROLE IS NOT KNOWN (auth loading, no org yet) NOTHING IS LOCKED and no notice shows:
 * the api is the authority and refuses a press, and a lock that flashes on and off tells a merchant something untrue.
 */
export function useCommerceAccess(): { known: boolean; canDecide: boolean; canAct: boolean } {
  const { org, orgs, isLoading } = useAuth();
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  if (isLoading || !role) return { known: false, canDecide: true, canAct: true };
  return { known: true, canDecide: canDecidePrices(role), canAct: canActOnPrices(role) };
}
