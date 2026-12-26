/**
 * The first part of every WhatsApp marketing query key (cart reminders, the cart button, promos).
 *
 * ★ ALONE IN ITS FILE ON PURPOSE (2026-12-26): hooks that every dashboard page shares (the emergency stop, the inbox's assistant pause) only need this word to refetch the WhatsApp status. Importing it from `use-wa-marketing.ts`
 * pulled that whole file and `carts-ac.ts` into pages that never show a cart: the Offers page grew about 20 KB and failed the bundle budget. `wa-marketing-key.test.ts` keeps it so.
 */
export const WA_KEY = "wa-marketing";
