// Plain module (no "use client"): shopify-try.tsx is a client module, and a server component that imports a value
// from a client module gets a client reference, not the value (SOON_TRY.includes is not a function -> /shopify 500).
export type TryKey = "ask" | "rails" | "catalog" | "cod" | "cart" | "brief";

/** The artifact's two jobs that no capability record backs yet: shown, and labelled. */
export const SOON_TRY: readonly TryKey[] = ["cart", "brief"];
