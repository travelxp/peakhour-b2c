/**
 * What the person is told when an Ask request is refused. Ask is free of Peaks but bounded: one organization may ask a limited number of questions a day (the api's
 * ASK_DAILY_LIMIT), and a store with no plan runs nothing (PLAN_INACTIVE). The SDK hands the response body over as the error's message, so the code is read from it.
 * Any other failure keeps the general sentence.
 */
export const ASK_GENERIC_ERROR = "Something went wrong, so this answer is incomplete. Nothing was changed.";
export const ASK_DAILY_LIMIT_WORDS = "Your team has asked a lot of questions today. Ask Peakhour will be ready again within a day.";
export const ASK_NO_PLAN_WORDS = "This store has no active plan, so Ask can't run. Choose a plan to carry on.";

export function askErrorWords(err: unknown): string {
  const text = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (/ASK_DAILY_LIMIT/.test(text)) return ASK_DAILY_LIMIT_WORDS;
  if (/PLAN_INACTIVE/.test(text)) return ASK_NO_PLAN_WORDS;
  return ASK_GENERIC_ERROR;
}

/** A refusal that retrying now cannot change: the Retry button is not offered. */
export const askErrorRetryable = (err: unknown): boolean => askErrorWords(err) === ASK_GENERIC_ERROR;
