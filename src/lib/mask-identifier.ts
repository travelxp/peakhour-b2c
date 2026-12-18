/** A phone-like identifier with all but its last three characters hidden; any other text (a name, "Contact") is returned as it is. */
export function maskIdentifier(raw: string): string {
  const t = raw.trim();
  if (!/^\+?[\d\s()-]{6,}$/.test(t)) return t;
  return `${"•".repeat(Math.max(t.length - 3, 0))}${t.slice(-3)}`;
}

/**
 * The masked number for a phone-like identifier, else null. A WhatsApp chat's id is a hash on purpose, and an id that is not a number is
 * never shown to the team, so a caller falls back to a plain label ("WhatsApp contact") and never prints the id.
 */
export function maskedPhone(raw: string | null | undefined): string | null {
  const t = (raw ?? "").trim();
  return /^\+?[\d\s()-]{6,}$/.test(t) ? maskIdentifier(t) : null;
}
