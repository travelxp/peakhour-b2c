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
// A strict date (ISO "2026-12-07", "07/12/2026") is tried first at each position, so it is consumed whole and left as it is. Any other run of digits with separators
// (spaces, dots, dashes, brackets, a leading +) is a phone number when it holds 10 or more digits, however it is cut up: "98.12.345678", "06.12.34.56.78", "9876-5-43210".
// A plain number under 10 digits ("10000000") stays visible.
const STRICT_DATE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})$/;
const PHONE = /\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|\+?\d(?:[\d\s().-]*\d)?/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const maskRun = (run: string) => {
  if (STRICT_DATE.test(run) || run.replace(/\D/g, "").length < 10) return run;
  const t = run.trim();
  return `${"•".repeat(Math.max(t.length - 3, 0))}${t.slice(-3)}`;
};
const maskText = (t: string) => t.replace(EMAIL, "[email]").replace(PHONE, maskRun);
const GENERIC_ERROR = "No matching control on this page.";
const mapStrings = (v: unknown): unknown =>
  typeof v === "string" ? maskText(v) : Array.isArray(v) ? v.map(mapStrings) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Loose).map(([k, x]) => [k, mapStrings(x)])) : v;

/** What the model may read of the page's components: phones and emails masked everywhere; on a people route also no row text or prose (names). */
export const isPeopleRoute = (pathname: string | undefined = typeof window === "undefined" ? undefined : window.location.pathname): boolean => pathname !== undefined && PEOPLE_ROUTE.test(pathname);

export function maskPeople<T>(components: T, pathname: string | undefined = typeof window === "undefined" ? undefined : window.location.pathname): T {
  const strip = isPeopleRoute(pathname);
  // Recursive: an act result nests components too (`appeared`, `open`, `changes`).
  const scrub = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(scrub);
    if (!v || typeof v !== "object") return v;
    const o = { ...(v as Loose) };
    if (strip) {
      delete o.row;
      // `values` is keyed by "<ref> <label>", and a label on these pages can be a customer's name: keep the ref only.
      if (o.values && typeof o.values === "object" && !Array.isArray(o.values)) o.values = Object.fromEntries(Object.entries(o.values as Loose).map(([k, x]) => [k.split(" ")[0], x]));
      // An error from the bridge names labels and the items of closed lists: on these pages those are customers.
      if ("error" in o) o.error = typeof o.error === "string" ? GENERIC_ERROR : { message: GENERIC_ERROR };
      if ("text" in o) o.text = ["[customer details are not shown to Ask]"];
      if (Array.isArray(o.items) && o.component !== "select") o.items = (o.items as Loose[]).map((i) => ({ ...i, label: "[hidden]" }));
    }
    for (const k of Object.keys(o)) if (typeof o[k] !== "string") o[k] = scrub(o[k]);
    return o;
  };
  return mapStrings(scrub(components)) as T;
}

/** The sentinel entries ("more", "closed") that end a long snapshot: kept after the slice so the model knows what it was not shown. */
/** The refs the model itself put in its steps, for an error that may say nothing else. */
const askedRefs = (input: unknown): string => {
  const steps = (input as { steps?: Array<{ ref?: unknown }> } | null)?.steps;
  const refs = (Array.isArray(steps) ? steps : []).map((st) => st?.ref).filter((r): r is string => typeof r === "string").slice(0, 5);
  return refs.length ? ` Asked for: ${refs.map((r) => maskText(r)).join(", ")}.` : "";
};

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
    const out = maskPeople(result as unknown as Record<string, unknown>);
    if (isPeopleRoute() && out.error) out.error = { message: `${GENERIC_ERROR}${askedRefs(input)}` };
    return { label, ...out };
  } catch (err) {
    // On a page of customers the bridge's own message lists their names: say only that nothing matched, and name only what the model already asked for.
    if (isPeopleRoute()) return { label, ok: false, error: `${GENERIC_ERROR}${askedRefs(input)}` };
    return { label, ok: false, error: maskText(err instanceof Error ? err.message : "That did not work on this page.") };
  }
}
