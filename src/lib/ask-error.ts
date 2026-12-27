/**
 * What the person is told when an Ask request is refused. Ask is free of Peaks but bounded: one organization may ask a limited number of questions a day (the api's
 * ASK_DAILY_LIMIT), and a store with no plan runs nothing (PLAN_INACTIVE). The SDK hands the response body over as the error's message, so the code is read from it.
 * AI_UNAVAILABLE is our own AI service being down (2026-12-24: our account was out of credit and every question failed for two hours as "Something went wrong"): the
 * person is told it is on our side, and Retry stays, because it works again the moment we fix it. AI_BUSY passes by itself. Any other failure keeps the general sentence.
 */
export const ASK_GENERIC_ERROR = "Something went wrong, so this answer is incomplete. Nothing was changed.";
export const ASK_DAILY_LIMIT_WORDS = "Your team has asked a lot of questions today. Ask Peakhour will be ready again within a day.";
export const ASK_NO_PLAN_WORDS = "This store has no active plan, so Ask can't run. Choose a plan to carry on.";
export const ASK_UNAVAILABLE_WORDS = "Peakhour's AI is not available right now. This is a problem on our side, not with your question. Please try again later.";
export const ASK_BUSY_WORDS = "Peakhour's AI is busy right now. Try again in a moment.";

export function askErrorWords(err: unknown): string {
  const text = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (/ASK_DAILY_LIMIT/.test(text)) return ASK_DAILY_LIMIT_WORDS;
  if (/PLAN_INACTIVE/.test(text)) return ASK_NO_PLAN_WORDS;
  if (/AI_UNAVAILABLE/.test(text)) return ASK_UNAVAILABLE_WORDS;
  if (/AI_BUSY/.test(text)) return ASK_BUSY_WORDS;
  return ASK_GENERIC_ERROR;
}

/** A refusal that retrying now cannot change: the Retry button is not offered. */
export const askErrorRetryable = (err: unknown): boolean => ![ASK_DAILY_LIMIT_WORDS, ASK_NO_PLAN_WORDS].includes(askErrorWords(err));
