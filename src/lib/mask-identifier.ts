/** A phone-like identifier with all but its last three characters hidden; any other text (a name, "Contact") is returned as it is. */
export function maskIdentifier(raw: string): string {
  const t = raw.trim();
  if (!/^\+?[\d\s()-]{6,}$/.test(t)) return t;
  return `${"•".repeat(Math.max(t.length - 3, 0))}${t.slice(-3)}`;
}
