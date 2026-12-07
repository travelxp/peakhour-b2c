/**
 * The page agent: the one ui-sdk bridge of the Console, and the three tools Ask runs on it.
 *
 * Created client-side after first paint (`PageAgentHost`, mounted in the dashboard layout) so it is not in the page's first load. Its `allow` is `planAgentAllow(ask)`:
 * it FAILS CLOSED: a field fill or an option pick runs; a press runs only on a control marked `data-agent-free` (Save paused, navigation, tabs); every other press, and every
 * `data-agent-confirm` step (anything that spends, Start above all), waits for the person in our own dialog (`PageAgentConfirm`). It never approves by itself. Every change goes through the control's own change callback, so the page's own route and role check
 * still decide, and Ask can press nothing the member could not.
 *
 * `runPageTool` is what Ask's `useChat` calls for the model's `snapshot`, `act` and `query`. A browser agent (WebMCP) gets the same tools through `registerTools`, and
 * its own `allow` says yes only because the bridge's `allow` above already asks the person.
 */

import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { planAgentAllow } from "@/lib/agent-allow";
import { askThePerson } from "@/lib/page-agent-confirm";
import { maskIdentifier } from "@/lib/mask-identifier";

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

type Loose = Record<string, unknown>;
/** Routes that list customers by name: their row text and prose are withheld from the model, since a name cannot be masked by pattern. */
const PEOPLE_ROUTE = /^\/dashboard\/(inbox|leads|orders|commerce|activity|content|presence\/reviews|presence\/requests|settings\/team)(\/|$)/;
// A date ("2026-12-07", "07/12/2026") is tried first at each position, so it is consumed whole and left as it is; any other run of 8 or more digits is a phone number.
const DATE = /^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})$/;
const PHONE = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\+?\d[\d\s()-]{6,}\d/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const maskText = (t: string) => t.replace(EMAIL, "[email]").replace(PHONE, (m) => (DATE.test(m) ? m : maskIdentifier(m)));
const mapStrings = (v: unknown): unknown =>
  typeof v === "string" ? maskText(v) : Array.isArray(v) ? v.map(mapStrings) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Loose).map(([k, x]) => [k, mapStrings(x)])) : v;

/** What the model may read of the page's components: phones and emails masked everywhere; on a people route also no row text or prose (names). */
export function maskPeople<T>(components: T, pathname: string | undefined = typeof window === "undefined" ? undefined : window.location.pathname): T {
  const strip = pathname !== undefined && PEOPLE_ROUTE.test(pathname);
  // Recursive: an act result nests components too (`appeared`, `open`, `changes`).
  const scrub = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(scrub);
    if (!v || typeof v !== "object") return v;
    const o = { ...(v as Loose) };
    if (strip) {
      delete o.row;
      if ("text" in o) o.text = ["[customer details are not shown to Ask]"];
      if (Array.isArray(o.items) && o.component !== "select") o.items = (o.items as Loose[]).map((i) => ({ ...i, label: "[hidden]" }));
    }
    for (const k of Object.keys(o)) if (typeof o[k] !== "string") o[k] = scrub(o[k]);
    return o;
  };
  return mapStrings(scrub(components)) as T;
}

/** The sentinel entries ("more", "closed") that end a long snapshot: kept after the slice so the model knows what it was not shown. */
const isSentinel = (c: unknown) => !!c && typeof c === "object" && ["more", "closed"].includes(String((c as Loose).component));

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
      const sentinels = all.filter(isSentinel);
      const real = all.filter((c) => !isSentinel(c));
      const kept = real.slice(0, SNAPSHOT_KEEP);
      const components = maskPeople([...kept, ...sentinels]);
      return { label, components, ...(real.length > kept.length ? { omitted: real.length - kept.length } : {}) };
    }
    if (tool === "query") return { label, found: maskPeople(await agent.query((input ?? {}) as Parameters<Bridge["query"]>[0])) };
    const result = await agent.act((input ?? { steps: [] }) as Parameters<Bridge["act"]>[0], { signal: run.signal });
    // What an act reports (appeared, open, values, changes, the error text) is page text too: masked the same way as a snapshot.
    return { label, ...maskPeople(result as unknown as Record<string, unknown>) };
  } catch (err) {
    return { label, ok: false, error: maskText(err instanceof Error ? err.message : "That did not work on this page.") };
  }
}
