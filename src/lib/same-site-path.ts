/**
 * Whether a value is a path on this site and nothing else. Ask shows links the model wrote, so every href goes through here.
 * Refused: anything not starting with one "/", a backslash or a "//" or "/\" anywhere (browsers read "\" as "/", so "/\evil.com" leaves the site),
 * control characters and whitespace, and an encoded slash or backslash (%2f, %5c) that a later decode could turn into one of those.
 */
export function isSameSitePath(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("/")) return false;
  if (value.includes("\\") || value.includes("//")) return false;
  if (/[\u0000-\u0020\u007f-\u009f\u2028\u2029]/.test(value)) return false;
  if (/%(?:2f|5c)/i.test(value)) return false;
  return true;
}
