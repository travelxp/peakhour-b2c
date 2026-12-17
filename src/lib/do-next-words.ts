/**
 * What the Do next "More" menu says, by class (lane HOME). Kept free of imports: the header reads Do next on every dashboard page, so this must not pull the
 * Home tiles or the integrations helpers into the shell's bundle.
 */
import type { DoNextClass } from "@/lib/api/do-next";

/** What the "More" menu offers and says, by class. Class c is never ignored. */
export const LATER_WORD: Record<DoNextClass, string> = { c: "in 2 hours", a: "tomorrow", s: "in 7 days" };
export const LATER_TOAST: Record<DoNextClass, string> = { c: "Back in 2 hours.", a: "Back tomorrow.", s: "Back in 7 days." };
export const IGNORE_TOAST: Record<DoNextClass, string | null> = { c: null, a: "Hidden here. It stays on its own page.", s: "Ignored." };
export const canIgnore = (cls: DoNextClass): boolean => cls !== "c";

