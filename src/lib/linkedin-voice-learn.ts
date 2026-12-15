import { ApiError } from "@/lib/api";
import type { LearnVoiceResult } from "@/lib/api/linkedin-content";
import { NO_PLAN_COPY, PLAN_INACTIVE_CODE } from "@/lib/no-plan";

/** What "Learn my voice again" says back, from what the api answered. Every refusal and failure says whether anything was charged. */

export function learnVoiceLine(r: LearnVoiceResult): { tone: "ok" | "info"; text: string } {
  if (r.outcome === "learned") {
    const n = r.generatedFrom;
    return { tone: "ok", text: `Learned your voice again from ${n} post${n === 1 ? "" : "s"}. New LinkedIn drafts use it.` };
  }
  return { tone: "info", text: `Publish at least ${r.minPosts} posts so Peakhour can learn your voice. Nothing was charged.` };
}

export type LearnVoiceFailure = { text: string; addPeaks: boolean; plan: boolean; retry: boolean };

export const LEARN_VOICE_EDITOR_ONLY = "Learning your voice uses Peaks, so it takes an editor role. Ask an owner or admin to change your role.";

export function learnVoiceFailure(err: unknown): LearnVoiceFailure {
  const base = { addPeaks: false, plan: false, retry: false };
  switch (err instanceof ApiError ? err.code : undefined) {
    case "CREDITS_EXHAUSTED":
      return { ...base, addPeaks: true, text: "Peakhour paused this because your Peaks are low. Add Peaks and it picks up again. Nothing was charged." };
    case PLAN_INACTIVE_CODE:
      return { ...base, plan: true, text: NO_PLAN_COPY };
    case "ENGINE_OFF":
      return { ...base, text: "This is switched off for your business, so Peakhour did not run it. Nothing was charged." };
    case "PRICE_UNAVAILABLE":
      return { ...base, retry: true, text: "This has no price set just now, so Peakhour did not run it. Nothing was charged." };
    case "PEAKS_READ_FAILED":
      return { ...base, retry: true, text: "Peakhour could not check your Peaks just now, so it did not run this. Nothing was charged." };
    case "ALREADY_RUNNING":
      return { ...base, text: "Peakhour is already learning your voice. Wait for it to finish. You are charged once." };
    case "FORBIDDEN":
      return { ...base, text: LEARN_VOICE_EDITOR_ONLY };
    default:
      return { ...base, retry: true, text: "Couldn't learn your voice just now. Try again in a moment. If you were charged, it shows on your Peaks page." };
  }
}
