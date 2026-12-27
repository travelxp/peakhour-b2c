/**
 * The one check for a post-sign-in return path (the `next` / `returnTo` value), shared by the sign-in form and the verify page so the two parsers
 * cannot disagree (S3-04: the form let `/<TAB>/evil.example` through, and the URL parser strips the tab, giving `//evil.example`).
 *
 * The value must begin with "/" and contain no control character, space or backslash (browsers read "\" as "/"), must not be protocol-relative
 * ("//host") and must carry no scheme ("://"). Anything else is `null`, never "fixed".
 */
const LINE_SEPARATORS = [String.fromCharCode(0x2028), String.fromCharCode(0x2029)];

export function safeReturnTo(v: string | null | undefined): string | null {
  if (!v) return null;
  if (!v.startsWith("/")) return null;
  if (/[\x00-\x20\x7f-\x9f\\]/.test(v)) return null;
  if (LINE_SEPARATORS.some((c) => v.includes(c))) return null;
  if (v.startsWith("//") || v.includes("://")) return null;
  return v;
}
