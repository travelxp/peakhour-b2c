/**
 * The page agent: the one ui-sdk bridge of the Console, and the three tools Ask runs on it.
 *
 * Created client-side after first paint (`PageAgentHost`, mounted in the dashboard layout) so it is not in the page's first load. Its `allow` is `planAgentAllow(ask)`:
 * a step with no confirm sentence runs, "Save paused" runs (it spends nothing), and every other `data-agent-confirm` step, Start above all, waits for the person in our
 * own dialog (`PageAgentConfirm`). It never approves by itself. Every change goes through the control's own change callback, so the page's own route and role check
 * still decide, and Ask can press nothing the member could not.
 *
 * `runPageTool` is what Ask's `useChat` calls for the model's `snapshot`, `act` and `query`. A browser agent (WebMCP) gets the same tools through `registerTools`, and
 * its own `allow` says yes only because the bridge's `allow` above already asks the person.
 */

import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { planAgentAllow } from "@/lib/agent-allow";
import { askThePerson } from "@/lib/page-agent-confirm";

export const PAGE_TOOLS = ["snapshot", "act", "query"] as const;
export type PageTool = (typeof PAGE_TOOLS)[number];
export const isPageTool = (name: string): name is PageTool => (PAGE_TOOLS as readonly string[]).includes(name);

/** The chip words (the api serves the same ones for the moment before a result arrives). */
export const PAGE_TOOL_LABEL: Record<PageTool, string> = {
  snapshot: "Looked at this page",
  act: "Changed this page",
  query: "Found something on this page",
};

/** Components of a snapshot kept in a tool result: the model reads it on every later step of the turn. */
const SNAPSHOT_KEEP = 80;

type Bridge = ReturnType<typeof createAgent>;
let bridge: Bridge | undefined;

/** The one bridge, made on first use in the browser. */
export function pageAgent(): Bridge {
  bridge ??= createAgent({ allow: (step, ctx) => planAgentAllow((sentence) => askThePerson(sentence, ctx?.signal))(step) });
  return bridge;
}

/** Makes the bridge and offers its tools to a browser agent. Returns the cleanup. */
export function startPageAgent(): () => void {
  const agent = pageAgent();
  return registerTools(agent, { allow: () => true });
}

export interface PageToolRun {
  /** The business the question was asked on. */
  askedOn: string | undefined;
  /** The business open now. */
  openNow: string | undefined;
  signal?: AbortSignal;
}

/**
 * Runs one model tool call on the page and returns what the model reads. Never throws: a failure is the result (`ok: false`), so the model can say so.
 * A call on a business other than the one the question was asked on is refused: the page behind it is another business's.
 */
export async function runPageTool(tool: PageTool, input: unknown, run: PageToolRun): Promise<Record<string, unknown>> {
  const label = PAGE_TOOL_LABEL[tool];
  if (!run.askedOn || run.askedOn !== run.openNow) {
    return { label, ok: false, error: "The business changed since this was asked, so nothing on this page was touched. Ask again from here." };
  }
  try {
    const agent = pageAgent();
    if (tool === "snapshot") {
      const all = agent.snapshot();
      const components = all.slice(0, SNAPSHOT_KEEP);
      return { label, components, ...(all.length > components.length ? { omitted: all.length - components.length } : {}) };
    }
    if (tool === "query") return { label, found: await agent.query((input ?? {}) as Parameters<Bridge["query"]>[0]) };
    const result = await agent.act((input ?? { steps: [] }) as Parameters<Bridge["act"]>[0], { signal: run.signal });
    return { label, ...(result as unknown as Record<string, unknown>) };
  } catch (err) {
    return { label, ok: false, error: err instanceof Error ? err.message : "That did not work on this page." };
  }
}
