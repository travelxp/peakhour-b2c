"use client";

import { useAuth } from "@/providers/auth-provider";
import { canDecidePrices } from "@/lib/commerce-decide";

/** OA5-1: whether the signed-in role may change live prices (the api refuses anyone below admin; this only spares the press). */
export function useCanDecidePrices(): boolean {
  const { org, orgs } = useAuth();
  return canDecidePrices(orgs?.find((o) => o._id === org?._id)?.role);
}
