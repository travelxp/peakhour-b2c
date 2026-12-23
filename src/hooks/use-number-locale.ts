"use client";

import { useSyncExternalStore } from "react";
import { numberLocaleVersion, subscribeNumberLocale } from "@/lib/number-format";

/**
 * Subscribes the calling component to the number locale (review round 2): the locale is module state set by the auth provider, so a component that formats numbers but never
 * reads `useAuth` kept its old strings when the person changed the format or /me arrived late. Call this where a tree must re-render on a change (the dashboard shell keys its
 * page area on it).
 */
export function useNumberLocale(): number {
  return useSyncExternalStore(subscribeNumberLocale, numberLocaleVersion, numberLocaleVersion);
}
