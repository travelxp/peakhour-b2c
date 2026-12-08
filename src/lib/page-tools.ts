/**
 * The names and chip words of the three page tools Ask runs. Kept apart from `page-agent.ts` (which carries the ui-sdk bridge) so Ask's chat code can name a tool
 * without pulling the bridge into the Ask page's first load.
 */

export const PAGE_TOOLS = ["snapshot", "act", "query"] as const;
export type PageTool = (typeof PAGE_TOOLS)[number];
export const isPageTool = (name: string): name is PageTool => (PAGE_TOOLS as readonly string[]).includes(name);

/** The chip words (the api serves the same ones for the moment before a result arrives). */
export const PAGE_TOOL_LABEL: Record<PageTool, string> = {
  snapshot: "Looked at this page",
  act: "Changed this page",
  query: "Found something on this page",
};
