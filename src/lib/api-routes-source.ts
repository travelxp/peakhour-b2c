/**
 * Test helper: read the peakhour-api route index's `/v1` base path, whichever way it is written.
 * Accepts `new Hono<…>().basePath("/v1")` (any quotes, any spacing) and `basePath(V1)` with `[export] const V1 = "/v1"` (api#2240).
 * Returns undefined when it finds neither, so a caller asserts the value (`toBe("/v1")`), never mere non-null.
 */
export function basePathOf(index: string): string | undefined {
  const call = /new\s+Hono\s*(?:<[^>]*>)?\s*\(\s*\)\s*\.basePath\s*\(\s*(?:(["'`])([^"'`]+)\1|([A-Za-z_$][\w$]*))\s*\)/.exec(index);
  if (!call) return undefined;
  if (call[2]) return call[2];
  const name = call[3]!.replace(/\$/g, "\\$");
  const decl = new RegExp(String.raw`(?:export\s+)?const\s+${name}\s*(?::\s*string\s*)?=\s*(["'` + "`" + String.raw`])([^"'` + "`" + String.raw`]+)\1`);
  return decl.exec(index)?.[2];
}
