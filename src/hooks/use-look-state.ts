"use client";

import { useSyncExternalStore } from "react";
import { lookState, serverLookState, subscribeLook, type LookState } from "@/lib/support-look";

/** Whether this tab is Peakhour support looking at a merchant's Dashboard. On its own: the shell of every page asks it. */
export const useLookState = (): LookState => useSyncExternalStore(subscribeLook, lookState, serverLookState);
