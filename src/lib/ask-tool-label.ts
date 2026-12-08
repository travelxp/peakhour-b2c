/**
 * Ask Peakhour: the words on a tool chip. They come from the api and nowhere else: a finished tool's output carries `label`, and `GET /v1/ask/labels`
 * (the helpers' own labels, by tool name) covers the moment before it finishes. A tool neither knows is shown as its name in words, so a new helper needs no edit here.
 */

/** The tool that only suggests the next questions: it is drawn as chips under the answer, never as a "reading" chip. */
export const FOLLOWUPS_TOOL = "followups";

export function toolChipLabel(name: string, output: unknown, labels?: Record<string, string> | null): string {
  if (output && typeof output === "object" && !Array.isArray(output)) {
    const own = (output as { label?: unknown }).label;
    if (typeof own === "string" && own.trim()) return own.trim();
  }
  return labels?.[name] ?? name.replace(/_/g, " ");
}
