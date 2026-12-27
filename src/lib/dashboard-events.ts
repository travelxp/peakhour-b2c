/**
 * Window events that let a component outside the dashboard shell ask the
 * shell's own widgets to open. The command menu and Raise a ticket live in
 * the Console header; an error screen or a 404 cannot reach their state, so
 * it dispatches one of these and the widget listens.
 */
export const OPEN_COMMAND_MENU_EVENT = "ph:open-command-menu";
export const OPEN_FEEDBACK_EVENT = "ph:open-feedback";
export const OPEN_ASK_EVENT = "ph:open-ask";

function fire(name: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(name));
}

export const openCommandMenu = (): void => fire(OPEN_COMMAND_MENU_EVENT);
/** What a caller can hand the Raise a ticket dialog: the kind to start on, and the error to attach ("Report this"). */
export interface RaiseRequest {
  kind?: "bug" | "question" | "idea";
  error?: { message: string; requestId?: string; path?: string; digest?: string };
  /** A code from a ticket link (`lib/support/about.ts`). The dialog turns a known one into the first line; never free text. */
  about?: string;
}

const KINDS = ["bug", "question", "idea"];

/** Keeps only what the dialog reads, so `onClick={openFeedback}` (which passes a click event) opens it plain. */
export function cleanRaiseRequest(input: unknown): RaiseRequest {
  if (!input || typeof input !== "object") return {};
  const r = input as { kind?: unknown; error?: unknown; about?: unknown; nativeEvent?: unknown; type?: unknown };
  if (r.nativeEvent !== undefined || typeof r.type === "string") return {};
  const out: RaiseRequest = {};
  if (typeof r.kind === "string" && KINDS.includes(r.kind)) out.kind = r.kind as RaiseRequest["kind"];
  if (typeof r.about === "string" && /^[a-z-]{1,30}$/.test(r.about)) out.about = r.about;
  const e = r.error as { message?: unknown; requestId?: unknown; path?: unknown; digest?: unknown } | undefined;
  if (e && typeof e.message === "string" && e.message.trim()) {
    out.error = {
      message: e.message.slice(0, 500),
      ...(typeof e.requestId === "string" && e.requestId ? { requestId: e.requestId.slice(0, 100) } : {}),
      ...(typeof e.path === "string" && e.path ? { path: e.path.slice(0, 300) } : {}),
      ...(typeof e.digest === "string" && e.digest ? { digest: e.digest.slice(0, 100) } : {}),
    };
  }
  return out;
}

/** Open Raise a ticket. `kind` skips the first step; `error` is attached as the last error (it opens as a problem). */
export const openFeedback = (request?: RaiseRequest): void => {
  if (typeof window === "undefined") return;
  const detail = cleanRaiseRequest(request);
  window.dispatchEvent(new CustomEvent<RaiseRequest>(OPEN_FEEDBACK_EVENT, { detail }));
};

/** Open the docked Ask Peakhour panel; `question` is sent as the first question of a new conversation. */
export const openAsk = (question?: string): void => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<{ question?: string }>(OPEN_ASK_EVENT, { detail: { question } }));
};
