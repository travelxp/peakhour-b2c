/**
 * Plain words for the two Commerce settings writes (the tax rate and the cost per item), as pure functions.
 * The api is the authority on every rule; this only reads its refusal and chooses the sentence a merchant sees.
 */

export const TAX_RATE_MAX = 100;
export const TAX_RATE_BAD = "Enter a percentage from 0 to 100, or clear it.";
export const TAX_TWO_DECIMALS = "Use at most two decimals.";

/** What the merchant typed -> the number to send, or the sentence that says what to fix. Empty is not zero: it is "nothing typed". */
export function parseTaxRateInput(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const text = raw.trim().replace(/%$/, "").trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false, error: TAX_RATE_BAD };
  if ((text.split(".")[1] ?? "").length > 2) return { ok: false, error: TAX_TWO_DECIMALS };
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > TAX_RATE_MAX) return { ok: false, error: TAX_RATE_BAD };
  return { ok: true, value };
}

export const PAYMENT_FEE_MAX = 10;
export const PAYMENT_FEE_BAD = "Enter a percentage from 0 to 10, with up to 2 decimals, or clear it.";

/** The payment fee as typed -> the number to send, or the sentence that says what to fix. Empty is not zero: it is "nothing typed" (Clear is the way to unset it). The api is the authority on the range. */
export function parsePaymentFeeInput(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const text = raw.trim().replace(/%$/, "").trim();
  if (!/^\d+(\.\d+)?$/.test(text) || (text.split(".")[1] ?? "").length > 2) return { ok: false, error: PAYMENT_FEE_BAD };
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0 || value > PAYMENT_FEE_MAX) return { ok: false, error: PAYMENT_FEE_BAD };
  return { ok: true, value };
}

export const COST_BAD = "Enter the cost per item as a number, for example 12.50.";

/** The cost per item as typed -> the plain decimal string the api takes, or what to fix. `decimals` is the store currency's own count. */
export function parseCostInput(raw: string, decimals: number): { ok: true; value: string } | { ok: false; error: string } {
  const text = raw.trim();
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(text)) return { ok: false, error: COST_BAD };
  const places = (text.split(".")[1] ?? "").length;
  if (places > decimals) {
    return { ok: false, error: decimals === 0 ? "This currency has no decimals; enter a whole number." : `Enter no more than ${decimals} decimal places.` };
  }
  return { ok: true, value: text };
}

const statusOf = (err: unknown): number => {
  const s = (err as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : 0;
};

/** The api's own sentence for a refusal it chose its words for (a 400 or 409), else null. */
const apiSentence = (err: unknown): string | null => {
  const m = (err as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : null;
};

/**
 * A failed write in words. 401 sign in again, 403 the role rule, 402/503 and the rest a plain "try again": the server stays the authority,
 * so a 400/404/409 shows its own sentence, which is already written for the merchant.
 */
export function writeFailureSentence(err: unknown, opts: { forbidden: string; fallback: string }): string {
  const status = statusOf(err);
  if (status === 401) return "Your session ended. Sign in again, then try once more.";
  if (status === 403) return opts.forbidden;
  if (status === 400 || status === 404 || status === 409) return apiSentence(err) ?? opts.fallback;
  return opts.fallback;
}
