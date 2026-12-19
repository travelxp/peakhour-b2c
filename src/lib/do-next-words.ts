/**
 * What the Do next "More" menu says, by class (lane HOME). Kept free of imports: the header reads Do next on every dashboard page, so this must not pull the
 * Home tiles or the integrations helpers into the shell's bundle.
 */
import type { DoNextClass } from "@/lib/api/do-next";

/** The words class: the job's class, or "p" for a Presence row (`<cls>:presence:<what>`), which is put off for 7 days and ignored for good whatever its class (the api's `laterMsOf` says the same). */
type Words = DoNextClass | "p";
const wordsOf = (job: { key: string; cls: DoNextClass }): Words => (job.key.split(":")[1] === "presence" ? "p" : job.cls);

/** What the "More" menu offers and says, by class. Class c is never ignored. */
export const LATER_WORD: Record<Words, string> = { c: "in 2 hours", a: "tomorrow", s: "in 7 days", p: "in 7 days" };
/** "Back in 2 hours." / "Back tomorrow." / "Back in 7 days.": the menu word, said as a toast. */
export const LATER_TOAST: Record<Words, string> = { c: `Back ${LATER_WORD.c}.`, a: `Back ${LATER_WORD.a}.`, s: `Back ${LATER_WORD.s}.`, p: `Back ${LATER_WORD.p}.` };
export const IGNORE_TOAST: Record<Words, string | null> = { c: null, a: "Hidden here. It stays on its own page.", s: "Ignored.", p: "Ignored for good." };
export const canIgnore = (cls: DoNextClass): boolean => cls !== "c";
export const laterWordOf = (job: { key: string; cls: DoNextClass }): string => LATER_WORD[wordsOf(job)];
export const laterToastOf = (job: { key: string; cls: DoNextClass }): string => LATER_TOAST[wordsOf(job)];
export const ignoreToastOf = (job: { key: string; cls: DoNextClass }): string => IGNORE_TOAST[wordsOf(job)] ?? "Ignored.";
