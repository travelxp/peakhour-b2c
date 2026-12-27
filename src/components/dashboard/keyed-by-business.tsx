"use client";

import { Fragment, type ReactNode } from "react";
import { useAuth } from "@/providers/auth-provider";

/**
 * Remounts what it holds when the person switches business. A form with its own typed-in state (Settings > Billing's invoice details) is the BUSINESS's: what was typed for one
 * business must never be saved to another, and a refetch for the new one must land on a fresh form, not on the old one's edits.
 */
export function KeyedByBusiness({ children }: { children: ReactNode }) {
  const { business } = useAuth();
  return <Fragment key={business?._id ?? "none"}>{children}</Fragment>;
}
