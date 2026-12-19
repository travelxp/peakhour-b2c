/**
 * What the Do next "More" menu says, by class (lane HOME). Kept free of imports: the header reads Do next on every dashboard page, so this must not pull the
 * Home tiles or the integrations helpers into the shell's bundle.
 */
import type { DoNextClass } from "@/lib/api/do-next";

/** What the "More" menu offers and says, by class. Class c is never ignored. */
export const LATER_WORD: Record<DoNextClass, string> = { c: "in 2 hours", a: "tomorrow", s: "in 7 days" };
/** "Back in 2 hours." / "Back tomorrow." / "Back in 7 days.": the menu word, said as a toast. */
export const LATER_TOAST: Record<DoNextClass, string> = { c: `Back ${LATER_WORD.c}.`, a: `Back ${LATER_WORD.a}.`, s: `Back ${LATER_WORD.s}.` };
export const IGNORE_TOAST: Record<DoNextClass, string | null> = { c: null, a: "Hidden here. It stays on its own page.", s: "Ignored." };
export const canIgnore = (cls: DoNextClass): boolean => cls !== "c";


/** A Presence row (`<cls>:presence:<what>`) is put off for 7 days whatever its class; the api's `laterMsOf` says the same. */
export const isPresenceJob = (key: string): boolean => key.split(":")[1] === "presence";
export const laterWordOf = (job: { key: string; cls: DoNextClass }): string => (isPresenceJob(job.key) ? LATER_WORD.s : LATER_WORD[job.cls]);
export const laterToastOf = (job: { key: string; cls: DoNextClass }): string => (isPresenceJob(job.key) ? LATER_TOAST.s : LATER_TOAST[job.cls]);
/** Ignore on a Presence row stops it (a grouped row returns only when it holds more); the others' words say where an ignored job still lives. */
export const ignoreToastOf = (job: { key: string; cls: DoNextClass }): string => (isPresenceJob(job.key) ? "Ignored for good." : (IGNORE_TOAST[job.cls] ?? "Ignored."));
